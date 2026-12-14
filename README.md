# chenfoong.com: Personal Portfolio

My personal portfolio website, built with plain HTML, CSS and JavaScript.

Live at [chenfoong.com](https://chenfoong.com), hosted on GitHub Pages. Pushing to `main` deploys it.

## How the site is put together

All the text lives in JSON files. A small Python script (`build.py`) puts that
text into an HTML template and writes `index.html`. The browser only ever sees
plain HTML, CSS and JavaScript; there is no framework, server or npm.

```
content/
  profile.json        hero, about me, contact details, social links, page title
  projects.json       every project card and its pop-up (text, tags, images, links)
  tools.json          the one list of tools/skills, used for project tags and the skills list
  CV-LimChenFoong.pdf
  CV-LimChenFoong.txt the same CV as plain text, for the "Copy CV as plain text" button
  icon.png
templates/
  index.template.html the page layout, with {{placeholders}} for the content
build.py              builds index.html from the two folders above
index.html            GENERATED: never edit it by hand

css/
  tokens.css          colours, fonts, sizes: change the look here
  base.css            resets and small shared rules
  layout.css          sections, containers, section titles, the background canvas
  components/         pieces used in several places (nav, buttons, tags, forms, pop-ups, glass panel)
  sections/           one file per page section (hero, about, portfolio, contact, footer)

js/
  main.js             starts every feature, in one readable list
  page-data.js        reads the data build.py puts into the page
  features/           one file per feature (particle swarm, glass, tabs, pop-ups, form...)

images/
  <project-id>/       original images for each project
  web/                smaller WebP copies made by scripts/make_web_images.py
  icons.svg           every icon on the site (GitHub, mail, arrows...)
scripts/
  make_web_images.py  makes the WebP copies
```

## Everyday changes

**Change some text:** edit the right file in `content/`, then run:

```bash
python3 build.py
```

**Update the CV:** replace `content/CV-LimChenFoong.pdf`, and update
`content/CV-LimChenFoong.txt` to match (the hero's copy button copies the text
file, so it is easy to paste into an AI tool or a form). Then build.

**Add a project:**
1. Put its images in `images/<project-id>/`.
2. Add an entry to `content/projects.json` (copy an existing one). `track` is
   `software` (Dev & security tab) or `design` (Art portfolio tab). `tools` uses
   ids from `content/tools.json`. The first image becomes the card thumbnail.
3. Make the web-sized images, then build:

```bash
python3 scripts/make_web_images.py
```

```bash
python3 build.py
```

**Add a new tool or skill:** add it to a group in `content/tools.json`. It then
shows up in the About skills list and can be used as a project tag. Skills used
in a project get a dot and list those projects when clicked.

**Change colours or fonts:** edit `css/tokens.css`.

**Change the nav:** edit `nav` in `content/profile.json`. Each link has a
`label`, the section it goes to (`target`) and an `icon` from `images/icons.svg`
(phones show only the icon, in a bar at the bottom of the screen).

`build.py` checks the content before writing anything. If a project uses a tool
that isn't in `tools.json`, an image file is missing, or alt text is empty, it
stops and says what to fix.

## Previewing locally

```bash
python3 scripts/preview.py
```

Then open http://localhost:5502. The JavaScript uses modules, which don't load
from a `file://` address, so it has to be served like this (or with VS Code
Live Server). Python's own `python3 -m http.server` drops files when a browser
asks for many at once, so the background sometimes doesn't load with it.

## Caching

`build.py` adds a short fingerprint to every CSS and JavaScript link and to
the icon sprite (`css/tokens.css?v=3e8d998d`), so visitors get a new file as
soon as it changes. The scripts that `main.js` imports get theirs from a list
in the page's `<head>` (an import map), also written by `build.py`. So run
`build.py` after any CSS or JavaScript change. GitHub Pages caches the page
itself for about 10 minutes.

## Requirements

- `build.py`: Python 3, nothing to install.
- `scripts/make_web_images.py`: Python 3 and Pillow (`pip install pillow`).
