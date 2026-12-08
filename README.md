# Common Ground — Team Bees

A responsive team decision-making website prototype designed to reduce groupthink by collecting independent perspectives before revealing authors.

## Features

- **Overview dashboard:** counts for active, near-deadline, and completed decisions. Expand each category to see decision names.
- **Blind Room:** create decisions with deadlines, submit perspectives, and read all submitted answers. Authors remain hidden in the interface until the deadline, then are revealed alongside their answers.
- **Messenger:** sample team and private conversations, create group chats or private conversations, search chats, and send messages.
- **Responsive layout:** desktop and mobile layouts.

## Run locally

Download the repository and open `index.html` in a modern browser. No build step is required.

## Publish with GitHub Pages

1. Open the repository's **Settings**.
2. Go to **Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the `main` branch and `/ (root)`, then save.
5. GitHub will show the published website URL in the Pages section after deployment.

## Prototype limitations — important

This version is a front-end prototype. It stores decisions and messages in the browser's `localStorage`. Data is therefore local to that browser/device and is not shared with teammates.

The Blind Room hides author names in the interface before the deadline, but this is **not secure multi-user anonymity**. The browser has the answer author data locally. Do not use this version for confidential, sensitive, or consequential decisions.

For a real team deployment, connect a shared backend (such as Supabase) and implement authentication, team membership, database-backed decisions/answers/messages, realtime updates, and server-side access policies that prevent clients from reading answer authors until the deadline.
