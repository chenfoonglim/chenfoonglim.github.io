/* ============================================================
   project-dialog.js: opens the details dialog when a project
   card is clicked, and fills it with that project's images,
   tags, description and links.
   The project text comes from content/projects.json (via build.py).
   ============================================================ */

import { openDialog, setUpDialog, closeOnBackdropClick } from './dialogs.js';
import { openLightbox } from './lightbox.js';

export function initProjectDialog(projects) {
    const dialog = document.getElementById('project-dialog');
    if (!dialog) {
        return;
    }

    const gallery = document.getElementById('project-dialog-gallery');
    const tagList = document.getElementById('project-dialog-tags');
    const year = document.getElementById('project-dialog-year');
    const title = document.getElementById('project-dialog-title');
    const description = document.getElementById('project-dialog-description');
    const links = document.getElementById('project-dialog-links');

    setUpDialog(dialog);
    closeOnBackdropClick(dialog);

    // One listener for every card: the card's title button carries the project id.
    // The tools row sits above the card's click area (so it can scroll), so a
    // click there opens the card too.
    document.addEventListener('click', function (event) {
        // Other parts of the page can open a project too: any element with
        // data-open-project and data-project-id (the skills pop-up uses this).
        const toolsRow = event.target.closest('.project-card-tools');
        const cardButton = toolsRow
            ? toolsRow.closest('.project-card').querySelector('.project-card-button')
            : event.target.closest('.project-card-button, [data-open-project]');
        if (cardButton) {
            showProject(cardButton.dataset.projectId);
        }
    });

    function showProject(projectId) {
        const project = projects[projectId];
        if (!project) {
            console.error('project-dialog.js: no project with id "' + projectId + '"');
            return;
        }

        title.textContent = project.title;
        year.textContent = project.year;
        description.textContent = project.description;
        fillTags(project);
        fillGallery(project);
        fillLinks(project);

        openDialog(dialog);
        gallery.scrollLeft = 0;
    }

    function fillTags(project) {
        tagList.innerHTML = '';
        tagList.appendChild(makeTag(project.type, 'tag tag-type'));
        for (const toolName of project.tools) {
            tagList.appendChild(makeTag(toolName, 'tag'));
        }
    }

    function fillGallery(project) {
        gallery.innerHTML = '';
        project.images.forEach(function (image, index) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'project-dialog-image-button';
            button.setAttribute('aria-label', 'View larger: ' + image.alt);
            button.addEventListener('click', function () {
                openLightbox(project.images, index);
            });

            const img = document.createElement('img');
            img.src = image.thumbnail;
            img.alt = image.alt;

            button.appendChild(img);
            gallery.appendChild(button);
        });
    }

    function fillLinks(project) {
        links.innerHTML = '';
        for (const link of project.links) {
            const anchor = document.createElement('a');
            anchor.className = 'button button-secondary';
            anchor.href = link.url;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.textContent = link.label;
            links.appendChild(anchor);
        }
    }
}

function makeTag(text, className) {
    const tag = document.createElement('li');
    tag.className = className;
    tag.textContent = text;
    return tag;
}
