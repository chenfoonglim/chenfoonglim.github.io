"""Builds index.html from the content files and the page template.

    python3 build.py

What it does, in order:
  1. Reads the three content files:
       content/profile.json   about you: name, title, about text, contact details, links
       content/projects.json  every project: title, year, type, tools, text, images
       content/tools.json     the one list of tools/skills (tags), in display groups
  2. Checks the content and stops with a readable message if something is wrong
     (a project uses a tool that isn't in tools.json, an image file is missing, ...).
  3. Fills templates/index.template.html with HTML for each section.
  4. Writes index.html.

Edit the content files or the template, never index.html: it is overwritten
every time this script runs.

Only the Python standard library is used, so there is nothing to install.
"""

import hashlib
import html
import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent
CONTENT_FOLDER = REPO_ROOT / "content"
TEMPLATE_FILE = REPO_ROOT / "templates" / "index.template.html"
OUTPUT_FILE = REPO_ROOT / "index.html"
ICON_SPRITE = "images/icons.svg"

GENERATED_NOTICE = (
    "<!--\n"
    "  GENERATED FILE: do not edit by hand.\n"
    "  This page is built by build.py from content/*.json and templates/index.template.html.\n"
    "  Edit those files, then run:  python3 build.py\n"
    "-->\n"
)

warnings = []


# ---------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------

def load_json(file_name):
    path = CONTENT_FOLDER / file_name
    try:
        with open(path, encoding="utf-8") as file:
            return json.load(file)
    except json.JSONDecodeError as error:
        stop(f"{path.name} is not valid JSON (line {error.lineno}, column {error.colno}): {error.msg}")


def stop(message):
    print(f"\nBuild stopped: {message}\n", file=sys.stderr)
    sys.exit(1)


# ---------------------------------------------------------------------------
# Checking the content
# ---------------------------------------------------------------------------

def build_tool_labels(tools_file):
    """Turn the grouped tool list into a simple lookup: tool id -> label."""
    labels = {}
    for group in tools_file["groups"]:
        for tool in group["tools"]:
            labels[tool["id"]] = tool["label"]
    return labels


def find_content_problems(profile, projects, tools_file):
    """Return a list of human-readable problems. An empty list means all good."""
    problems = []

    # Tools: every id must be unique, or a tag could mean two things.
    seen_tool_ids = set()
    for group in tools_file["groups"]:
        for tool in group["tools"]:
            if tool["id"] in seen_tool_ids:
                problems.append(f'tools.json: the tool id "{tool["id"]}" is listed twice.')
            seen_tool_ids.add(tool["id"])

    # Site settings.
    if not profile["hero"].get("role"):
        problems.append('profile.json: hero > role (the title under your name) is empty.')

    # Nav: each link needs an icon (phones show only the icon) that exists in the sprite.
    sprite = (REPO_ROOT / ICON_SPRITE).read_text(encoding="utf-8")
    for link in profile["nav"]:
        icon_name = link.get("icon")
        if not icon_name:
            problems.append(f'profile.json: the nav link "{link.get("label")}" has no "icon".')
        elif f'id="{icon_name}"' not in sprite:
            problems.append(f'profile.json: the nav icon "{icon_name}" is not in {ICON_SPRITE}.')

    # Projects.
    track_ids =[track["id"] for track in profile["portfolio"]["tracks"]]
    seen_project_ids = set()
    for project in projects:
        name = project.get("id", "(project without an id)")

        for field in ["id", "track", "title", "year", "type", "tools", "summary", "description", "images"]:
            if field not in project:
                problems.append(f'projects.json: "{name}" is missing the "{field}" field.')

        if project.get("id") in seen_project_ids:
            problems.append(f'projects.json: the project id "{name}" is used twice.')
        seen_project_ids.add(project.get("id"))

        if project.get("track") not in track_ids:
            problems.append(f'projects.json: "{name}" has track "{project.get("track")}", but the only tracks are {track_ids} (see profile.json > portfolio > tracks).')

        for tool_id in project.get("tools", []):
            if tool_id not in seen_tool_ids:
                problems.append(f'projects.json: "{name}" uses the tool "{tool_id}", which is not in tools.json.')

        if not project.get("images"):
            problems.append(f'projects.json: "{name}" has no images; the card needs at least one for its thumbnail.')
        for image in project.get("images", []):
            if not (REPO_ROOT / image["file"]).exists():
                problems.append(f'projects.json: "{name}" points to {image["file"]}, which does not exist.')
            if not image.get("alt", "").strip():
                problems.append(f'projects.json: "{name}" has an image without alt text ({image["file"]}).')

        for link in project.get("links", []):
            if not link.get("label") or not link.get("url"):
                problems.append(f'projects.json: "{name}" has a link without a "label" or "url".')

    # Files the profile points to.
    cv = profile["hero"]["cv"]
    for file_path in [profile["hero"]["photo"]["file"], cv["file"], cv["textFile"]]:
        if not (REPO_ROOT / file_path).exists():
            problems.append(f"profile.json points to {file_path}, which does not exist.")

    return problems


# ---------------------------------------------------------------------------
# Small helpers used by the section builders
# ---------------------------------------------------------------------------

def escape(text):
    """Make text safe to put inside HTML."""
    return html.escape(text, quote=True)


def text_with_links(text):
    """Escape text, then turn [label](https://...) into a link.

    This is the only formatting the content files support, so paragraphs can
    contain a link without putting raw HTML in the JSON.
    """
    escaped = escape(text)
    link_pattern = re.compile(r"\[([^\]]+)\]\((https?://[^)\s]+)\)")

    def make_link(match):
        label = match.group(1)
        url = match.group(2)
        return f'<a href="{url}" target="_blank" rel="noopener noreferrer">{label}</a>'

    return link_pattern.sub(make_link, escaped)


def icon(name, css_class="icon"):
    """An icon from the sprite in images/icons.svg.

    The sprite link carries a fingerprint (?v=...) like the CSS and JS, so
    browsers fetch it again when an icon is added or changed.
    """
    return (f'<svg class="{css_class}" aria-hidden="true" focusable="false">'
            f'<use href="{ICON_SPRITE}?v={file_version(ICON_SPRITE)}#{name}"></use></svg>')


def web_image(original_file, width):
    """Path of the smaller web copy made by scripts/make_web_images.py.

    images/stars/login.png + 800 -> images/web/stars/login-800.webp
    Falls back to the original (with a warning) if the copy hasn't been made.
    """
    original = Path(original_file)
    relative = original.relative_to("images")
    web_copy = Path("images/web") / relative.parent / f"{original.stem}-{width}.webp"
    if (REPO_ROOT / web_copy).exists():
        return web_copy.as_posix()
    warnings.append(f"No web copy of {original_file} yet (run: python3 scripts/make_web_images.py). Using the original.")
    return original_file


def file_version(relative_path):
    """A short fingerprint of a file's contents, for cache busting.

    Adding ?v=<fingerprint> to a CSS/JS link means browsers fetch the file
    again whenever it changes, and keep using their cached copy otherwise.
    """
    path = REPO_ROOT / relative_path
    if not path.exists():
        stop(f"the template links to {relative_path}, which does not exist.")
    digest = hashlib.sha1(path.read_bytes()).hexdigest()
    return digest[:8]


def build_script_versions():
    """An import map: gives the scripts that main.js imports a fingerprint too.

    The scripts import each other by plain name ('./swarm-about.js'). The map
    tells the browser to load "swarm-about.js?v=<fingerprint>" instead, so a
    changed script is fetched again straight away. Very old browsers ignore it.
    """
    lines = []
    for path in sorted((REPO_ROOT / "js").rglob("*.js")):
        name = path.relative_to(REPO_ROOT).as_posix()
        if name != "js/main.js":       # has its own link in the template
            lines.append(f'    "./{name}": "./{name}?v={file_version(name)}"')
    return '{ "imports": {\n' + ",\n".join(lines) + "\n} }"


def indent(text, spaces):
    """Indent every line of a block of HTML, so the generated page stays readable."""
    padding = " " * spaces
    lines = text.split("\n")
    return "\n".join(padding + line if line.strip() else line for line in lines)


# ---------------------------------------------------------------------------
# Section builders. Each returns a block of HTML for one {{placeholder}}.
# ---------------------------------------------------------------------------

def build_nav(profile):
    items = []
    for link in profile["nav"]:
        # Phones show only the icon; the label stays for screen readers.
        items.append(
            f'<li><a class="nav-link" href="#{link["target"]}">'
            f'{icon(link["icon"], "icon nav-icon")}'
            f'<span class="nav-label">{escape(link["label"])}</span></a></li>'
        )
    return "\n".join(items)


def build_social_links(profile):
    items = []
    for link in profile["socialLinks"]:
        items.append(
            f'<li><a class="panel social-link" data-glass-edge="5" href="{link["url"]}" target="_blank" rel="noopener noreferrer" '
            f'aria-label="{escape(link["label"])}">{icon(link["icon"])}</a></li>'
        )
    return "\n".join(items)


def build_hero(profile):
    hero = profile["hero"]
    photo_src = web_image(hero["photo"]["file"], 800)
    # The smaller line under the title is optional: leave "tagline" out to hide it.
    tagline_html = ""
    if hero.get("tagline"):
        tagline_html = f'    <p class="hero-tagline">{escape(hero["tagline"])}</p>'
    return f"""<div class="hero-intro">
    <p class="hero-greeting">{escape(hero["greeting"])}</p>
    <h1 class="hero-name">{escape(hero["name"])}</h1>
</div>

<div class="hero-photo">
    <span class="panel hero-photo-circle" aria-hidden="true" data-glass-edge="36" data-glass-bend="65" data-glass-spectrum="0.4"><span class="hero-photo-bevel"></span></span>
    <img class="hero-photo-image" src="{photo_src}" alt="{escape(hero["photo"]["alt"])}" width="800" height="1280" fetchpriority="high">
</div>

<div class="hero-details">
    <p class="hero-role"><span class="hero-role-text">{escape(hero["role"])}</span></p>
{tagline_html}
    <ul class="social-links">
{indent(build_social_links(profile), 8)}
    </ul>
    <div class="hero-actions">
        <a class="button button-primary" href="#contact">{escape(hero["messageButtonLabel"])}</a>
        <a class="button button-secondary" href="{hero["cv"]["file"]}" download>{escape(hero["cv"]["label"])}</a>
    </div>
    <a class="hero-copy-cv" href="{hero["cv"]["textFile"]}" target="_blank" rel="noopener">{icon("copy", "icon hero-copy-cv-icon")}<span class="hero-copy-cv-label">{escape(hero["cv"]["copyLabel"])}</span></a>
</div>"""


def projects_by_tool(projects):
    """For each tool id, the ids of the projects that used it (in page order)."""
    used_in = {}
    for project in projects:
        for tool_id in project["tools"]:
            used_in.setdefault(tool_id, []).append(project["id"])
    return used_in


def build_skill_rows(tools_file, projects):
    """The skills as tags, one row per group.

    A tool used in a project is a button with a dot: clicking it lists
    those projects (js/features/skills.js). The others are plain tags.
    """
    used_in = projects_by_tool(projects)
    rows = []
    for group in tools_file["groups"]:
        tags = []
        for tool in group["tools"]:
            count = len(used_in.get(tool["id"], []))
            if count:
                tags.append(
                    f'<li><button class="skill-tag" type="button" data-skill="{tool["id"]}" '
                    f'aria-expanded="false">{escape(tool["label"])}'
                    f'<span class="skill-tag-dot" aria-hidden="true"></span></button></li>'
                )
            else:
                tags.append(f'<li class="skill-tag">{escape(tool["label"])}</li>')
        rows.append(f"""<div class="skill-row">
    <dt class="skill-row-label">{escape(group["label"])}</dt>
    <dd><ul class="skill-tag-list">{"".join(tags)}</ul></dd>
</div>""")
    return "\n".join(rows)


def build_about(profile, tools_file, projects):
    about = profile["about"]
    education = about["education"]

    paragraphs = []
    for paragraph in about["background"]["paragraphs"]:
        paragraphs.append(f"<p>{text_with_links(paragraph)}</p>")

    work_areas = []
    for area in about["workAreas"]["items"]:
        work_areas.append(f"""<div class="work-area">
    <h4 class="work-area-title">{escape(area["title"])}</h4>
    <p class="work-area-text">{escape(area["text"])}</p>
</div>""")

    return f"""<h2 class="section-title">{escape(about["title"])}</h2>

<div class="about-grid">
    <article class="panel about-card about-background" data-glass-spectrum="0">
        <h3 class="about-card-title">{escape(about["background"]["title"])}</h3>
{indent(chr(10).join(paragraphs), 8)}
    </article>

    <article class="panel about-card about-education" data-glass-spectrum="0">
        <h3 class="about-card-title">{escape(education["title"])}</h3>
        <p class="education-degree">{escape(education["degree"])}<br>{escape(education["major"])}</p>
        <p class="education-school">{escape(education["school"])}, {escape(education["year"])}</p>
        <p class="education-wam"><strong class="education-wam-score">{escape(education["wam"])}</strong> <span class="education-wam-label">{escape(education["wamLabel"])}</span></p>
    </article>

    <article class="panel about-card about-work-areas" data-glass-spectrum="0">
        <h3 class="about-card-title">{escape(about["workAreas"]["title"])}</h3>
        <div class="work-area-list">
{indent(chr(10).join(work_areas), 12)}
        </div>
    </article>

    <article class="panel about-card about-skills" data-glass-spectrum="0">
        <h3 class="about-card-title">{escape(about["skillsTitle"])}</h3>
        <p class="skills-hint">{escape(about["skillsHint"])}</p>
        <dl class="skill-rows">
{indent(build_skill_rows(tools_file, projects), 12)}
        </dl>
    </article>
</div>"""


def build_tool_tags(project, tool_labels):
    """One tag per tool the project used."""
    tags = []
    for tool_id in project["tools"]:
        tags.append(f'<li class="tag">{escape(tool_labels[tool_id])}</li>')
    return "".join(tags)


def build_project_card(project, tool_labels):
    thumbnail = web_image(project["images"][0]["file"], 800)
    return f"""<li>
    <article class="panel project-card">
        <img class="project-card-image" src="{thumbnail}" alt="" loading="lazy">
        <div class="project-card-body">
            <img class="project-card-reflection" src="{thumbnail}" alt="" aria-hidden="true" loading="lazy">
            <p class="tag tag-type project-card-type">{escape(project["type"])}</p>
            <h3 class="project-card-title">
                <button class="project-card-button" type="button" data-project-id="{project["id"]}">{escape(project["title"])}</button>
            </h3>
            <p class="project-card-summary">{escape(project["summary"])}</p>
            <ul class="tag-list project-card-tools" aria-label="Tools">{build_tool_tags(project, tool_labels)}</ul>
            <p class="project-card-year">{escape(project["year"])}</p>
        </div>
    </article>
</li>"""


def build_portfolio(profile, projects, tool_labels):
    portfolio = profile["portfolio"]

    tab_buttons = []
    panels = []
    for index, track in enumerate(portfolio["tracks"]):
        is_first = index == 0
        tab_buttons.append(
            f'<button class="project-tab" type="button" data-track="{track["id"]}" '
            f'aria-pressed="{"true" if is_first else "false"}">{escape(track["label"])}</button>'
        )

        cards = []
        for project in projects:
            if project["track"] == track["id"]:
                cards.append(build_project_card(project, tool_labels))

        hidden_attribute = "" if is_first else " hidden"
        panels.append(f"""<div class="project-panel" data-track-panel="{track["id"]}"{hidden_attribute}>
    <ul class="project-strip">
{indent(chr(10).join(cards), 8)}
    </ul>
</div>""")

    return f"""<header class="section-header">
    <h2 class="section-title">{escape(portfolio["title"])}</h2>
    <p class="section-subtitle">{escape(portfolio["subtitle"])}</p>
</header>
<hr class="section-divider">

<div class="project-tabs" role="group" aria-label="Project type">
{indent(chr(10).join(tab_buttons), 4)}
</div>

<div class="project-panels">
{indent(chr(10).join(panels), 4)}
</div>"""


def build_contact(profile):
    contact = profile["contact"]
    form = contact["form"]
    fields = form["fields"]

    details = []
    for detail in contact["details"]:
        details.append(f"""<div class="panel contact-detail">
    <span class="contact-detail-icon">{icon(detail["icon"])}</span>
    <div>
        <dt class="contact-detail-label">{escape(detail["label"])}</dt>
        <dd class="contact-detail-value">{escape(detail["value"])}</dd>
    </div>
</div>""")

    return f"""<header class="section-header">
    <h2 class="section-title">{escape(contact["title"])}</h2>
    <p class="section-subtitle">{escape(contact["subtitle"])}</p>
</header>
<hr class="section-divider">

<div class="contact-body">
    <dl class="contact-details">
{indent(chr(10).join(details), 8)}
    </dl>

    <form class="contact-form" id="contact-form" action="{form["endpoint"]}" method="POST">
        <input type="hidden" name="access_key" value="{form["accessKey"]}">

        <div class="form-row">
            <div class="form-field">
                <label for="contact-name">{escape(fields["name"]["label"])}</label>
                <input type="text" id="contact-name" name="name" placeholder="{escape(fields["name"]["placeholder"])}" autocomplete="name" required>
            </div>
            <div class="form-field">
                <label for="contact-email">{escape(fields["email"]["label"])}</label>
                <input type="email" id="contact-email" name="email" placeholder="{escape(fields["email"]["placeholder"])}" autocomplete="email" required>
            </div>
        </div>

        <div class="form-field">
            <label for="contact-subject">{escape(fields["subject"]["label"])}</label>
            <input type="text" id="contact-subject" name="subject" placeholder="{escape(fields["subject"]["placeholder"])}">
        </div>

        <div class="form-field">
            <label for="contact-message">{escape(fields["message"]["label"])}</label>
            <textarea id="contact-message" name="message" rows="7" placeholder="{escape(fields["message"]["placeholder"])}" required></textarea>
        </div>

        <button class="button button-primary contact-submit" type="submit">{escape(form["submitLabel"])}</button>
    </form>
</div>"""


def build_page_data(profile, projects, tool_labels):
    """The data the JavaScript needs (project dialog, form messages).

    It goes into the page as JSON inside <script type="application/json">, so
    the scripts never need a second copy of the text.
    """
    projects_for_dialog = {}
    for project in projects:
        images = []
        for image in project["images"]:
            images.append({
                "thumbnail": web_image(image["file"], 800),
                "large": web_image(image["file"], 1800),
                "alt": image["alt"],
            })
        projects_for_dialog[project["id"]] = {
            "title": project["title"],
            "year": project["year"],
            "type": project["type"],
            "tools": [tool_labels[tool_id] for tool_id in project["tools"]],
            "description": project["description"],
            "images": images,
            "links": project.get("links", []),
        }

    form = profile["contact"]["form"]
    cv = profile["hero"]["cv"]
    data = {
        "projects": projects_for_dialog,
        # Skills tags: which projects used each tool, and the pop-up's heading.
        "skills": {
            "usedIn": projects_by_tool(projects),
            "usedInLabel": profile["about"]["skillsUsedInLabel"],
        },
        # The plain-text CV, so the copy button can put it on the clipboard instantly.
        "cv": {
            "text": (REPO_ROOT / cv["textFile"]).read_text(encoding="utf-8").strip() + "\n",
            "copyLabel": cv["copyLabel"],
            "copiedLabel": cv["copiedLabel"],
            "copyFailedLabel": cv["copyFailedLabel"],
        },
        "contactForm": {
            "endpoint": form["endpoint"],
            "submitLabel": form["submitLabel"],
            "sendingLabel": form["sendingLabel"],
            "success": form["success"],
            "error": form["error"],
        },
    }
    page_data_json = json.dumps(data, ensure_ascii=False, indent=2)
    # "</" inside a <script> block would end it early; this keeps the JSON safe.
    return page_data_json.replace("</", "<\\/")


# ---------------------------------------------------------------------------
# Filling the template
# ---------------------------------------------------------------------------

def fill_template(template, inline_values, blocks):
    page = template

    # Short values that sit inside a line, e.g. <title>{{title}}</title>.
    for name, value in inline_values.items():
        placeholder = "{{" + name + "}}"
        if placeholder not in page:
            stop(f"the template has no {placeholder} placeholder.")
        page = page.replace(placeholder, value)

    # Blocks of HTML that sit on their own line, indented to match the template.
    for name, block in blocks.items():
        pattern = re.compile(r"^( *)\{\{" + name + r"\}\}$", re.MULTILINE)
        match = pattern.search(page)
        if match is None:
            stop(f"the template has no {{{{{name}}}}} placeholder.")
        leading_spaces = len(match.group(1))
        page = page[:match.start()] + indent(block, leading_spaces) + page[match.end():]

    # {{asset path}} -> path?v=fingerprint (cache busting for CSS, JS and the icon sprite).
    def versioned_asset(match):
        path = match.group(1)
        return f"{path}?v={file_version(path)}"

    page = re.sub(r"\{\{asset ([^}]+)\}\}", versioned_asset, page)

    leftover = re.search(r"\{\{[^}]*\}\}", page)
    if leftover:
        stop(f"the template still has an unfilled placeholder: {leftover.group(0)}")
    return page


def main():
    profile = load_json("profile.json")
    projects = load_json("projects.json")["projects"]
    tools_file = load_json("tools.json")

    problems = find_content_problems(profile, projects, tools_file)
    if problems:
        print("\nThe content has problems that need fixing first:\n", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        stop(f"{len(problems)} problem(s) found.")

    tool_labels = build_tool_labels(tools_file)

    inline_values = {
        "title": escape(profile["site"]["title"]),
        "description": escape(profile["site"]["description"]),
        "copyright": escape(profile["site"]["copyright"]),
    }
    blocks = {
        "scriptVersions": build_script_versions(),
        "nav": build_nav(profile),
        "hero": build_hero(profile),
        "about": build_about(profile, tools_file, projects),
        "portfolio": build_portfolio(profile, projects, tool_labels),
        "contact": build_contact(profile),
        "pageData": build_page_data(profile, projects, tool_labels),
    }

    template = TEMPLATE_FILE.read_text(encoding="utf-8")
    page = fill_template(template, inline_values, blocks)

    # The notice goes right after <!DOCTYPE html>, which must stay the first line.
    page = page.replace("<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + GENERATED_NOTICE, 1)
    OUTPUT_FILE.write_text(page, encoding="utf-8")

    for warning in sorted(set(warnings)):
        print(f"Warning: {warning}")
    print(f"Built {OUTPUT_FILE.name}: {len(projects)} projects, {len(tool_labels)} tools.")


if __name__ == "__main__":
    main()
