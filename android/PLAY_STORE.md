# Google Play release

Package `co.societyofmind.learn` (permanent after the first upload). Android 13 or newer, targets API 36.

## Images

`(cd android && npm ci --ignore-scripts && node package-site.mjs) && node scripts/play-screenshots.cjs play-store-images`
makes six screenshots each for phone, 7-inch and 10-inch tablets and the feature graphic. The notebook shot uses a made-up account with a simulated Drive.

## Store listing

**App name** (30 max): Society of Mind Learn

**Short description** (80 max): Daily robotics, C++ and Python lessons with your own notebook alongside.

**Full description**

> Learn robotics by doing a little every day.
>
> Society of Mind Learn turns a big subject into a daily plan: something to read, something to watch, something to build, and a short quiz to check it stuck.
>
> COURSES
> • C++ refresh: 21 days from modern C++ foundations to an indoor robotics capstone
> • Python for robotics: five days of hands-on labs
> • Deep Learning Foundations
>
> STUDY IN ONE PLACE
> • Read lessons and watch videos full screen
> • Keep a notebook open beside any lesson, video or PDF, and write in it with a stylus, a finger or the keyboard
> • Each course you start gets its own notebook, with a heading for every lesson
> • Open your own PDFs, highlight them and write in the margins
> • Download lessons and books to study offline
>
> SEE HOW IT CONNECTS
> • Concept Mind maps how ideas across the courses build on each other
> • Daily quizzes and progress show what to review
>
> YOUR WORK STAYS YOURS
> • Browse and study without an account
> • Sign in with Google to sync progress across devices
> • Notebooks are saved in your own Google Drive; Learn can only reach files it made or you picked
> • Delete your account at any time, in the app or on the web
>
> Free, with no ads. Some readings and videos are on other websites and need a connection.

Category **Education**. Website `https://learn.societyofmind.co/`. Privacy policy `https://learn.societyofmind.co/privacy/`.

## App content answers

| Question | Answer |
| --- | --- |
| Ads | No |
| App access | Some features need sign-in. Courses, lessons, quizzes and PDFs work without an account; notebooks and sync use Google sign-in. Give reviewers a spare Google account |
| Target age | 16–17 and 18+. Do not select under 13: that brings in the Families policy |
| Content rating | Reference/education. No violence, sexual content, gambling, drugs or profanity; users cannot see or message each other; no location sharing; no purchases |
| News, government, financial, health | No to all |
| Advertising ID | Not used |

### Data safety

Collects data: yes. Shared with third parties: no. Encrypted in transit: yes. Deletion: yes, in the app and at `https://learn.societyofmind.co/account/delete/`. All of it is optional (only when signed in) and is not processed ephemerally.

| Type | What | Purpose |
| --- | --- | --- |
| Personal info: Name | Google display name | App functionality, Account management |
| Personal info: User IDs | Google account identifier | App functionality, Account management |
| Personal info: Other info | Profile picture link | Account management |
| Files and docs | PDFs you sync | App functionality |
| App activity: Other user-generated content | Notes, handwriting on PDFs | App functionality |
| App activity: Other actions | Progress, quiz answers, study dates | App functionality |

Not collected: email address, location, contacts, payment details, audio, advertising ID, crash logs. Notebooks go straight to the learner's own Drive. Update this table before turning on memberships (purchase history) or adding any SDK.

## Releasing

1. Actions, **Google Play build**, Run workflow on main. Download `learn-play-signed-…` and unzip it to get `app-release.aab`.
2. Play Console, Testing, upload it. The first upload fixes the package name and enrols in Play App Signing (keep the default: Google creates the key).
3. App integrity, copy the **App signing key** SHA-1 into a new Android OAuth client for `co.societyofmind.learn` in the Google Cloud project Learn already uses.
4. Personal accounts created after 13 November 2023 need a closed test with at least 12 testers opted in for 14 days in a row before production.

Course materials are used on the basis that Learn is free. *Think Python* is licensed for noncommercial use: review it, and the other third-party readings, before charging for anything.
