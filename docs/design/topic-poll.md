# Topic poll

We chose Lines. The question and answers sit in the post with a thin divider. Counts and percentages align down the right edge, even when a choice wraps. A check and the primary color identify your choices. The bars use the share of voters who selected each answer, so multiple-choice totals may exceed 100%.

A vote reveals the results in place. Subsequent updates move the bars from their current lengths in 250 ms and roll the counts. Reduced motion skips the movement. The server renders the question and choices. WebSocket signals refresh the results each viewer can see.

The original boxed rows and Tiles took more room on phones. Ring needed a separate legend. Bars put the labels over the data. Fold added a tap to compare results. Lines keeps the full comparison visible while folding the less frequent management actions.
