export const useSessionQuery = () => ({data:{ user: {id: 42} }})
export const fetcher = async ({args}) => Response.json({
  hint: { kind: 'member', at: null, minimum: null },
  text: args.query.reveal === '1' ? 'This week’s tasting challenge is to brew one coffee at two temperatures. Share the sweeter cup in Introductions.' : null
})