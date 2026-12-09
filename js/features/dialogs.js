/* ============================================================
   dialogs.js: shared behaviour for the page's <dialog> pop-ups.
   The browser already handles Esc and moving focus in and out;
   this adds the rest:
     - buttons with data-close-dialog close their dialog
     - the page behind doesn't scroll while a dialog is open
   ============================================================ */

export function openDialog(dialog) {
    if (dialog.open) {
        return;
    }
    dialog.showModal();
    document.body.classList.add('has-open-dialog');
}

export function setUpDialog(dialog) {
    const closeButtons = dialog.querySelectorAll('[data-close-dialog]');
    for (const button of closeButtons) {
        button.addEventListener('click', function () {
            dialog.close();
        });
    }

    // When a dialog closes, let the page scroll again, unless another
    // dialog is still open underneath (the lightbox opens over the project dialog).
    dialog.addEventListener('close', function () {
        const stillOpen = document.querySelector('dialog[open]');
        if (!stillOpen) {
            document.body.classList.remove('has-open-dialog');
        }
    });
}

/* Close a dialog when the dimmed area around its content is clicked.
   A click on the backdrop is reported with the <dialog> itself as the target. */
export function closeOnBackdropClick(dialog) {
    dialog.addEventListener('click', function (event) {
        if (event.target === dialog) {
            dialog.close();
        }
    });
}
