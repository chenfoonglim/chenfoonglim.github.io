# Repository Working Rules

## Original repository is read-only

- Treat this repository (`chenfoonglim.github.io`) as strictly read-only after this file is created.
- Never create, edit, rename, move, delete, format, or generate files in this repository.
- Never run commands in this repository that may modify files, dependencies, Git state, caches, build output, or metadata.
- Read-only inspection commands are allowed.

## Editable working copy

- Work only in the sibling directory `../chenfoonglim-working`.
- The working directory is a file-only copy of this repository and must not contain the original `.git` directory or Git history.
- Make all implementation changes, dependency operations, generated output, and verification-related writes in that working copy only.
- If the working copy is missing or stale, do not silently write to or synchronize from the original repository. Explain the situation and agree on a safe refresh approach with the user.

## Returning approved changes

- Never copy changes back into the original repository.
- After the user reviews and explicitly approves the changes, provide exact shell commands for the user to run to copy the approved files into the original repository.
- Prefer file-specific copy commands. Do not suggest a broad destructive sync command.
- Clearly identify any new, modified, or deleted files. For deletions, provide separate explicit commands and warn that they remove files.

## Project context

- The maintained project context belongs in the working copy's `AGENTS.md`.
- Read that file before doing work in the working copy.
