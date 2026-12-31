import React from 'react'

import { FeedbackControls } from '../../../../packages/vitnode/src/tanstack/content/feedback'

const labels = {
  ratingTitle: 'Rate this topic',
  voteTitle: 'Was this helpful?',
  upvote: 'Vote up',
  downvote: 'Vote down',
  ratingsCount: 'Ratings',
  noRatings: 'No ratings yet',
  retryFeedback: 'Reload ratings',
  errorFeedback: 'Couldn’t save your feedback. Try again.',
  removeRating: 'Remove rating',
  removeVote: 'Remove vote',
  writeReview: 'Add a comment',
}

/** The same controls as the topic footer, with local sample selections. */
export default function FeedbackDemo() {
  const [vote, setVote] = React.useState<number | null>(1)
  const [rating, setRating] = React.useState<number | null>(4)
  const count = rating === null ? 12 : 13
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-5 p-5 text-foreground">
      <p className="text-sm font-medium text-muted-foreground">
        Forum / Community support
      </p>
      <h1 className="text-3xl font-semibold tracking-tight">
        How do I keep track of new replies?
      </h1>
      <p className="leading-relaxed">
        I want to follow a discussion and pick up where I stopped reading when I
        come back on my phone.
      </p>
      <FeedbackControls
        labels={labels}
        locale="en"
        busy={false}
        summary={{
          vote,
          rating,
          canRespond: true,
          ratings: count,
          average: (54 + (rating ?? 0)) / count,
          score: 17 + (vote ?? 0),
        }}
        onSave={(input) =>
          input.kind === 'vote' ? setVote(input.value) : setRating(input.value)
        }
      />
    </main>
  )
}
