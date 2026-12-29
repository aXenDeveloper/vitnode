# VitNode UX comparison

[PR #1085](https://github.com/aXenDeveloper/vitnode/pull/1085) · [Capture report](https://github.com/aXenDeveloper/vitnode/actions/runs/52497342654)

The 28 public screenshots show the same seven routes at 390 × 844 and 1366 × 900 in Chrome, with English messages, reduced motion and a fresh local demo database. Both runs reported zero horizontal document overflow at each size. Forum and Blog show their empty states. The public AdminCP route shows its sign-in screen. Four additional captures show the signed-in queue below. Open a screenshot for the full size.

| Before | After |
| --- | --- |
| [canary 5ead57a](https://github.com/aXenDeveloper/vitnode/commit/5ead57a14c1671c4a86285f9fb8ff34fae424cfe) | [UX aaf3585](https://github.com/aXenDeveloper/vitnode/commit/aaf358520ab4b8ed05dc1728aaeed7fceafd9f01) |

## What to check

- On registration, compare when password requirements become visible. Try typing, leaving the field and returning with the keyboard.
- On sign-in, compare the height of touch inputs, then use a screen reader to check whether the recovery action is separate from the password label.
- On Search and Discover, compare the explanation on a narrow screen. Try a filter that returns no matches and reset it without losing the search phrase.
- For long content and dialogs, also test the signed-in flow with real records. The screenshots cover the first viewport of public pages only.

## Background jobs in AdminCP

[PR #1084](https://github.com/aXenDeveloper/vitnode/pull/1084) · [Before capture](https://github.com/aXenDeveloper/vitnode/actions/runs/52499483161/job/162417417024) · [After capture and action checks](https://github.com/aXenDeveloper/vitnode/actions/runs/52500031156)

Compare the existing queue on 5ead57a with the expanded failed job on adea16d. Each isolated demo had four example records. The test registered its first local administrator and signed in through the form. It confirmed the cancellation of a pending job and a retry of a failed job. Both requests returned HTTP 200. This checks the controls and API response. It does not measure worker completion. The table scrolls within its own panel on narrow screens.

| Before · desktop | After · desktop |
| --- | --- |
| ![Queue](before-jobs-1366.png) | ![Background jobs](after-jobs-1366.png) |

| Before · narrow window | After · narrow window |
| --- | --- |
| ![Queue on a narrow screen](before-jobs-390.png) | ![Background jobs on a narrow screen](after-jobs-390.png) |

## Registration

| Before · mobile | After · mobile |
| --- | --- |
| ![Registration before on mobile](before-register-390.png) | ![Registration after on mobile](after-register-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![Registration before on desktop](before-register-1366.png) | ![Registration after on desktop](after-register-1366.png) |

## Member sign-in

| Before · mobile | After · mobile |
| --- | --- |
| ![Member sign-in before on mobile](before-login-390.png) | ![Member sign-in after on mobile](after-login-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![Member sign-in before on desktop](before-login-1366.png) | ![Member sign-in after on desktop](after-login-1366.png) |

## Search

| Before · mobile | After · mobile |
| --- | --- |
| ![Search before on mobile](before-search-390.png) | ![Search after on mobile](after-search-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![Search before on desktop](before-search-1366.png) | ![Search after on desktop](after-search-1366.png) |

## Discover

| Before · mobile | After · mobile |
| --- | --- |
| ![Discover before on mobile](before-discover-390.png) | ![Discover after on mobile](after-discover-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![Discover before on desktop](before-discover-1366.png) | ![Discover after on desktop](after-discover-1366.png) |

## Forum

| Before · mobile | After · mobile |
| --- | --- |
| ![Forum before on mobile](before-forum-390.png) | ![Forum after on mobile](after-forum-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![Forum before on desktop](before-forum-1366.png) | ![Forum after on desktop](after-forum-1366.png) |

## Blog

| Before · mobile | After · mobile |
| --- | --- |
| ![Blog before on mobile](before-blog-390.png) | ![Blog after on mobile](after-blog-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![Blog before on desktop](before-blog-1366.png) | ![Blog after on desktop](after-blog-1366.png) |

## AdminCP sign-in

| Before · mobile | After · mobile |
| --- | --- |
| ![AdminCP sign-in before on mobile](before-admin-390.png) | ![AdminCP sign-in after on mobile](after-admin-390.png) |

| Before · desktop | After · desktop |
| --- | --- |
| ![AdminCP sign-in before on desktop](before-admin-1366.png) | ![AdminCP sign-in after on desktop](after-admin-1366.png) |
