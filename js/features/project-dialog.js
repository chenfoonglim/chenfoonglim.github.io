/* ============================================================
   project-dialog.js: opens the details dialog when a project
   card is clicked, and fills it with that project's images,
   tags, description and links.
   The project text comes from content/projects.json (via build.py).
   ============================================================ */

import { openDialog, setUpDialog, closeOnBackdropClick } from './dialogs.js';
import { openLightbox } from './lightbox.js';
import { createCardMorph } from './card-morph.js';
import { closeOnSwipeDown } from './swipe-close.js';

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

    // Opened from a card, the whole card grows into the dialog and the
    // dialog shrinks back into it on closing (card-morph.js). Every way of closing
    // (the button, the backdrop, Esc) goes through dialog.close(), which
    // waits for the shrink before really closing.
    const panel = dialog.querySelector('.project-dialog-card');
    const morph = createCardMorph(dialog, panel);
    const reallyClose = HTMLDialogElement.prototype.close.bind(dialog);
    dialog.close = function () {
        if (!morph.close(reallyClose)) {
            reallyClose();
        }
    };
    dialog.addEventListener('cancel', function (event) {
        event.preventDefault();
        dialog.close();
    });

    // Phones: swipe down to close. Opened from a card, it shrinks back into
    // the card from wherever the finger let go; otherwise it slides away.
    let cameFromCard = false;
    closeOnSwipeDown(dialog, panel, {
        isBusy: function () { return panel.style.transform !== ''; },
        closesItself: function () { return cameFromCard; },
    });

    // One listener for every card: the card's title button carries the project id.
    // A click anywhere on a card opens it (the photo and the tools row sit
    // outside the title button's click area).
    document.addEventListener('click', function (event) {
        // Other parts of the page can open a project too: any element with
        // data-open-project and data-project-id (the skills pop-up uses this).
        const card = event.target.closest('.project-card');
        const cardButton = card
            ? card.querySelector('.project-card-button')
            : event.target.closest('[data-open-project]');
        if (cardButton) {
            showProject(cardButton.dataset.projectId, card);
        }
    });

    function showProject(projectId, fromCard) {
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

        cameFromCard = Boolean(fromCard);
        if (fromCard) {
            keepPhotoShape(fromCard);
        }
        morph.open(fromCard, function () {
            openDialog(dialog);
            panel.scrollTop = 0;
            gallery.scrollLeft = 0;
        });
    }

    // The first image in the strip is the card's photo. Giving it the photo's
    // shape now means its place is right before the browser has loaded it again.
    function keepPhotoShape(card) {
        const photo = card.querySelector('.project-card-image');
        const firstImage = gallery.querySelector('img');
        if (photo && photo.naturalWidth && firstImage) {
            firstImage.style.aspectRatio = photo.naturalWidth + ' / ' + photo.naturalHeight;
        }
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
