/* ============================================================
   skills.js: the "Skills & tools" tags in About.

   - A tag with a dot is a tool used in at least one project.
     Clicking it opens a small pop-up next to it listing those
     projects (thumbnail, title, type and year); clicking a project
     opens its usual project pop-up (project-dialog.js).
   - Clicking anywhere on the skills card sends a ripple through the
     background dots: this sends a "swarm-ripple" event that
     js/features/swarm.js listens for.

   The pop-up is a native popover (#skill-popover in the template),
   so clicking outside it or pressing Escape closes it.
   ============================================================ */

const GAP = 8;                           // pixels between the tag and the pop-up
const EDGE = 12;                         // keep the pop-up this far inside the window

export function initSkills(skills, projects) {
    const card = document.querySelector('.about-skills');
    const popover = document.getElementById('skill-popover');
    if (!card || !popover || !skills || !popover.showPopover) {
        return;
    }
    const title = document.getElementById('skill-popover-title');
    const list = document.getElementById('skill-popover-list');

    let openTag = null;
    let justClosed = { tag: null, time: 0 };

    // ── Ripple ──

    card.addEventListener('pointerdown', function (event) {
        window.dispatchEvent(new CustomEvent('swarm-ripple', {
            detail: { x: event.clientX, y: event.clientY }
        }));
    });

    // ── Pop-up ──

    card.addEventListener('click', function (event) {
        const tag = event.target.closest('button.skill-tag');
        if (!tag) {
            return;
        }
        // Clicking the open tag again closes it. (The click outside the
        // pop-up has already closed it a moment ago, so don't reopen.)
        if (justClosed.tag === tag && performance.now() - justClosed.time < 400) {
            return;
        }
        show(tag);
    });

    popover.addEventListener('toggle', function (event) {
        if (event.newState === 'closed' && openTag) {
            openTag.setAttribute('aria-expanded', 'false');
            justClosed = { tag: openTag, time: performance.now() };
            openTag = null;
        }
    });

    // It sits next to the tag, so it closes when the page moves.
    window.addEventListener('scroll', closePopover, { passive: true });
    window.addEventListener('resize', closePopover);

    // Choosing a project: close this pop-up; project-dialog.js opens the project.
    list.addEventListener('click', function (event) {
        if (event.target.closest('[data-open-project]')) {
            closePopover();
        }
    });

    function show(tag) {
        const projectIds = skills.usedIn[tag.dataset.skill] || [];
        title.textContent = skills.usedInLabel + ' ' + projectIds.length + (projectIds.length === 1 ? ' project' : ' projects');
        list.replaceChildren();
        for (const projectId of projectIds) {
            const project = projects[projectId];
            if (project) {
                list.appendChild(projectItem(projectId, project));
            }
        }

        if (openTag) {
            openTag.setAttribute('aria-expanded', 'false');
        }
        openTag = tag;
        tag.setAttribute('aria-expanded', 'true');
        if (!popover.matches(':popover-open')) {
            popover.showPopover();
        }
        place(tag);
    }

    function closePopover() {
        if (popover.matches(':popover-open')) {
            popover.hidePopover();
        }
    }

    /* Below the tag, centred on it; above it if there isn't room below. */
    function place(tag) {
        const tagBox = tag.getBoundingClientRect();
        const width = popover.offsetWidth;
        const height = popover.offsetHeight;
        let left = tagBox.left + tagBox.width / 2 - width / 2;
        left = Math.max(EDGE, Math.min(window.innerWidth - width - EDGE, left));
        let top = tagBox.bottom + GAP;
        if (top + height > window.innerHeight - EDGE) {
            top = Math.max(EDGE, tagBox.top - GAP - height);
        }
        popover.style.left = Math.round(left) + 'px';
        popover.style.top = Math.round(top) + 'px';
    }
}

function projectItem(projectId, project) {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'skill-popover-project';
    button.dataset.openProject = '';
    button.dataset.projectId = projectId;

    const thumbnail = document.createElement('img');
    thumbnail.className = 'skill-popover-thumb';
    thumbnail.src = project.images[0] ? project.images[0].thumbnail : '';
    thumbnail.alt = '';
    thumbnail.loading = 'lazy';

    const text = document.createElement('span');
    const name = document.createElement('span');
    name.className = 'skill-popover-name';
    name.textContent = project.title;
    const meta = document.createElement('span');
    meta.className = 'skill-popover-meta';
    meta.textContent = project.type + ' · ' + project.year;
    text.append(name, meta);

    button.append(thumbnail, text);
    item.appendChild(button);
    return item;
}
