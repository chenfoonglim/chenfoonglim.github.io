/* ============================================================
   contact-form.js: sends the contact form to Web3Forms without
   leaving the page, then shows a "sent" or "failed" dialog.
   The browser checks required fields and the email format before
   the submit event fires (the inputs use `required` and type="email").
   Without JavaScript the form still works: it posts normally.
   ============================================================ */

import { openDialog, setUpDialog, closeOnBackdropClick } from './dialogs.js';

export function initContactForm(settings) {
    const form = document.getElementById('contact-form');
    const resultDialog = document.getElementById('form-result');
    if (!form || !resultDialog || !settings) {
        return;
    }

    const submitButton = form.querySelector('button[type="submit"]');
    const resultIcon = document.getElementById('form-result-icon');
    const resultTitle = document.getElementById('form-result-title');
    const resultMessage = document.getElementById('form-result-message');

    setUpDialog(resultDialog);
    closeOnBackdropClick(resultDialog);

    form.addEventListener('submit', async function (event) {
        event.preventDefault();

        submitButton.disabled = true;
        submitButton.textContent = settings.sendingLabel;

        const wasSent = await sendForm();

        submitButton.disabled = false;
        submitButton.textContent = settings.submitLabel;

        if (wasSent) {
            form.reset();
        }
        showResult(wasSent);
    });

    /* Returns true if Web3Forms accepted the message, false otherwise. */
    async function sendForm() {
        try {
            const response = await fetch(settings.endpoint, {
                method: 'POST',
                headers: { Accept: 'application/json' },
                body: new FormData(form)
            });
            const result = await response.json();
            return result.success === true;
        } catch (error) {
            console.error('contact-form.js: sending failed', error);
            return false;
        }
    }

    function showResult(wasSent) {
        const text = wasSent ? settings.success : settings.error;
        const iconName = wasSent ? 'success' : 'error';

        // Keep the sprite address (with its ?v= fingerprint), change only the icon name.
        const use = resultIcon.querySelector('use');
        use.setAttribute('href', use.getAttribute('href').split('#')[0] + '#' + iconName);
        resultTitle.textContent = text.title;
        resultMessage.textContent = text.message;
        resultDialog.classList.toggle('is-error', !wasSent);

        // Once the "sent" pop-up is closed, the globe behind the form shows
        // the message flying to Perth (swarm-contact.js).
        if (wasSent) {
            resultDialog.addEventListener('close', function () {
                window.dispatchEvent(new CustomEvent('swarm-message'));
            }, { once: true });
        }
        openDialog(resultDialog);
    }
}
