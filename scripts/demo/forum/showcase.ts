/**
 * The everyday threads `--analytics-showcase` adds between the hand-written
 * conversations: questions that get solved, questions nobody answers, a week
 * when half the forum brews the same coffee, and the posts moderators deal
 * with. Same syntax as `conversations.ts`; `{slot}` comes from the variant,
 * so each thread is about its own grinder, bag or recipe.
 */

export interface ShowcaseThread {
  /** Index of the reply that solves it, in forums that take solutions. */
  answer?: number;
  /** Key of a forum in `DEMO_FORUMS`. */
  forum: string;
  /** Written so any of them can be left out, in the order they would come. */
  replies: readonly string[];
  text: string;
  /** What the starter writes under the answer. */
  thanks?: string;
  title: string;
  variants: readonly Readonly<Record<string, string>>[];
}

export const SHOWCASE_THREADS: readonly ShowcaseThread[] = [
  {
    forum: "espresso",
    title: "{coffee} tastes sour at 1:2, what now?",
    text: `Dose is {dose}, yield is double that, and I land around {time}. The {coffee} still tastes sharp and thin.

I have already gone two steps finer. Should I keep going, or change something else first?`,
    replies: [
      "How old is the bag? Anything under a week off roast fights back like that.",
      "Pull it longer before you go finer again. 1:2.5 with the same grind changed everything for my light roasts.",
      "Check the water temperature too. I run {coffee} at 94 °C and it is a different drink.",
      "Seconding the longer ratio. Sour and thin is almost always too little extraction, and yield is the easiest thing to move.",
      "Do you stir the shot before tasting? The first sip is all acid if you don't.",
      "I would lock the dose at {dose} and only change one thing per shot. Write it down, it goes faster than it sounds.",
    ],
    answer: 1,
    thanks:
      "1:2.5 did it. Sweeter, still bright, no more puckering. Thank you!",
    variants: [
      { coffee: "washed Kenyan", dose: "18 g", time: "24 seconds" },
      { coffee: "natural Ethiopian", dose: "17 g", time: "22 seconds" },
      { coffee: "light Colombian", dose: "18.5 g", time: "27 seconds" },
      { coffee: "Costa Rican honey", dose: "16 g", time: "25 seconds" },
      { coffee: "washed Rwandan", dose: "20 g", time: "23 seconds" },
      { coffee: "Guatemalan single origin", dose: "18 g", time: "21 seconds" },
    ],
  },
  {
    forum: "espresso",
    title: "Channeling on every other shot ({basket})",
    text: `One shot is lovely, the next one sprays all over the counter. Same dose, same grind, same {basket}.

My prep is: grind, {prep}, tamp, lock in. What am I doing differently without noticing?`,
    replies: [
      "Almost certainly the prep: {prep} leaves clumps at the bottom you can't see. Try a thin needle tool, all the way down.",
      "Is the basket dry when you dose? A wet ring at the edge is an instant channel.",
      "Weigh the dose after grinding, not before. Mine was swinging by nearly a gram.",
      "Slow the tamp down. Level matters far more than hard.",
      "Mine stopped when I left a bit more headspace. If the puck touches the screen it cracks before the pump is even at pressure.",
    ],
    answer: 0,
    thanks:
      "Bought a needle tool for a few euros, ten shots in a row without a spray. Marked as the answer.",
    variants: [
      { basket: "18 g precision basket", prep: "a quick shake" },
      { basket: "stock double basket", prep: "tapping the side" },
      { basket: "20 g basket", prep: "a finger swipe" },
      { basket: "bottomless portafilter", prep: "a couple of taps" },
    ],
  },
  {
    forum: "espresso",
    title: "What do you do with {leftover}?",
    text: `After dialing in I always end up with {leftover}. Throwing coffee away feels wrong.

What do you use yours for?`,
    replies: [
      "Tiramisu. Always tiramisu.",
      "Ice cubes for tomorrow's iced latte. No more watery drinks.",
      "I freeze it in small jars and use it for baking. Chocolate cake loves it.",
      "Honestly? The sink. I have made my peace with it.",
      "Affogato for whoever is awake.",
    ],
    variants: [
      { leftover: "three half-decent shots" },
      { leftover: "a jug of over-extracted espresso" },
      { leftover: "the last 30 g of a bag" },
    ],
  },
  {
    forum: "espresso",
    title: "My {milk} keeps going {fault}, help",
    text: `I can do silky foam with ordinary milk, but with {milk} it turns {fault} every single time.

Pitcher is 350 ml, steam pressure is fine. Is it me or the milk?`,
    replies: [
      "A bit of both. Stop adding air much earlier, around lukewarm, and spend the rest of the time just rolling it.",
      "Buy the barista version of {milk}. The ordinary one simply has too little protein.",
      "Stop at 55 °C instead of 65. Plant milks split when they get hot.",
      "Colder milk and a colder jug buy you a few more seconds, which helps a lot.",
      "Swirl it until you pour. It separates while you admire your work.",
    ],
    answer: 0,
    thanks: "Less air and stopping early fixed it. I poured an actual heart!",
    variants: [
      { fault: "bubbly", milk: "oat milk" },
      { fault: "flat", milk: "soy milk" },
      { fault: "grainy", milk: "almond milk" },
      { fault: "stiff", milk: "lactose-free milk" },
    ],
  },
  {
    forum: "filter",
    title: "{brewer} drawdown takes {time}, too slow?",
    text: `Recipe is {recipe}. The bed looks like mud at the end and the cup is bitter.

Grinding coarser helps the time but then it tastes empty. Where do I go from here?`,
    replies: [
      "Pour lower and slower. Splashing pushes the fines into the paper and everything clogs.",
      "Fewer pours. I went from five to two and lost a full minute without touching the grinder.",
      "Which filters? Some batches are much slower than others, it isn't always you.",
      "Do not judge by the clock alone. If {time} tasted good nobody would care.",
      "Rinse the paper with a lot of hot water and try skipping the swirl at the end.",
    ],
    answer: 1,
    thanks:
      "Two pours, one minute faster and no bitterness. Did not expect that to be it.",
    variants: [
      { brewer: "V60", time: "5 minutes", recipe: "18 g to 300 g, five pours" },
      {
        brewer: "Chemex",
        time: "8 minutes",
        recipe: "42 g to 700 g, four pours",
      },
      {
        brewer: "Kalita",
        time: "4:45",
        recipe: "20 g to 320 g, pulsing every 30 seconds",
      },
      {
        brewer: "Origami",
        time: "4:30",
        recipe: "15 g to 250 g with a big swirl",
      },
      {
        brewer: "Switch",
        time: "6 minutes",
        recipe: "20 g to 300 g, steeped for two",
      },
    ],
  },
  {
    forum: "filter",
    title: "Travel brewing: {kit}, what would you change?",
    text: `Two weeks away with one small bag. I'm packing {kit} and pre-ground coffee from {source}.

Anything I'll regret leaving at home?`,
    replies: [
      "A tiny scale. Guessing the dose in a hotel mug is how holidays go wrong.",
      "Paper filters weigh nothing, take twice as many as you think.",
      "Hotel kettles rarely boil properly. Preheat everything twice.",
      "Leave the pre-ground at home and buy on the way. Half the fun is finding the local roaster.",
      "Bottled water. The tap water on my last trip flattened every coffee I had.",
    ],
    variants: [
      { kit: "an AeroPress and a hand grinder", source: "my usual roaster" },
      { kit: "a collapsible dripper", source: "the shop next door" },
      { kit: "a steel French press", source: "a café in town" },
      { kit: "only a cloth filter", source: "a friend who roasts" },
    ],
  },
  {
    forum: "filter",
    title: "Does {tweak} actually do anything?",
    text: `Every video says to try {tweak}. I did it for a week and honestly could not tell.

Has anyone done a proper blind test?`,
    replies: [
      "Blind, three cups, twice: I picked the right one three times out of six. So, no.",
      "It does for very light coffees. With medium roasts I can't tell either.",
      "It makes me pay attention, and that is what improves the cup.",
      "Placebo or not, my mornings are better with a ritual in them.",
      "Try it with someone else pouring. The result is humbling.",
    ],
    variants: [
      { tweak: "a 45 second bloom" },
      { tweak: "spraying the beans before grinding" },
      { tweak: "sifting out the fines" },
      { tweak: "chilling the first drops of the brew" },
      { tweak: "a swirl after every pour" },
    ],
  },
  {
    forum: "filter",
    title: "Water in {city} is very {water}, which recipe?",
    text: `Moved to {city} last month and nothing tastes like it used to. The water report says it's {water}.

Do you filter, mix your own or just buy bottles?`,
    replies: [
      "Mix your own. Distilled water plus a pinch of two minerals, a litre costs next to nothing.",
      "Half tap, half distilled is the lazy version and gets you most of the way.",
      "A jug filter helps with the taste and does nothing for the hardness, whatever the box says.",
      "Bottles are fine, just read the label. Look for a low number in the dry residue line.",
      "I live nearby and gave up on filtering. Mixing takes two minutes a week.",
    ],
    answer: 0,
    thanks:
      "Mixed my first batch yesterday. The same bag tastes like I remember it. Thanks!",
    variants: [
      { city: "Poznań", water: "hard" },
      { city: "Leipzig", water: "hard" },
      { city: "Gothenburg", water: "soft" },
      { city: "Valencia", water: "hard" },
      { city: "Porto", water: "soft" },
    ],
  },
  {
    forum: "coldbrew",
    title: "Cold brew at {ratio} for {hours}: too much?",
    text: `My jar takes a litre. I went with {ratio}, coarse, {hours} in the fridge, and it came out like syrup.

Dilute it, or start again with less coffee?`,
    replies: [
      "Dilute it, that's concentrate. One part of yours to one or two parts water or milk.",
      "Shorter next time. After about 16 hours you mostly get wood.",
      "Try it on the counter for 12 hours instead. Sweeter, and you use less coffee.",
      "I use 1:15 when I want to drink it straight from the jar.",
      "Strain it twice, half of what tastes heavy is silt.",
    ],
    answer: 0,
    thanks:
      "One to one with cold water and it's perfect. I nearly threw it out.",
    variants: [
      { ratio: "1:5", hours: "24 hours" },
      { ratio: "1:8", hours: "20 hours" },
      { ratio: "1:6", hours: "a whole weekend" },
      { ratio: "1:7", hours: "18 hours" },
    ],
  },
  {
    forum: "coldbrew",
    title: "Best beans for cold brew: {left} or {right}?",
    text: `I'm making a big batch for the weekend and can't decide between {left} and {right}.

What has worked for you?`,
    replies: [
      "{left}, without thinking twice. Chocolate and nuts love cold water.",
      "{right} if you drink it black, {left} if milk goes in.",
      "Whatever is two weeks past its best. Cold brew forgives everything.",
      "Mix them. Two thirds {left}, one third {right}.",
    ],
    variants: [
      { left: "a dark Brazilian", right: "a natural Ethiopian" },
      { left: "a Sumatran", right: "a washed Colombian" },
      { left: "an espresso blend", right: "a light Kenyan" },
    ],
  },
  {
    forum: "grinders",
    title: "{grinder} for {use}: worth it?",
    text: `I'm mostly brewing {use} and looking at {grinder}. Reviews are all over the place.

Anyone here who has lived with one for a year?`,
    replies: [
      "A year and a half, no regrets. Clean it monthly and it behaves.",
      "For {use} it's plenty. You would pay twice as much for a difference you notice once a week.",
      "Look at second hand first. Burrs are cheap to replace and people upgrade constantly.",
      "Mine was noisy from day one, but the cup is great. Know your neighbours.",
      "Ask how it adjusts between brew methods. If you switch often, that decides it.",
      "Take the one with parts you can order. That's my whole buying guide.",
    ],
    answer: 1,
    thanks:
      "Ordered one. Thanks for talking me out of the model twice the price.",
    variants: [
      { grinder: "a small conical", use: "pour-over" },
      { grinder: "a 54 mm flat burr grinder", use: "espresso" },
      { grinder: "a hand grinder", use: "one cup a day" },
      { grinder: "a used shop grinder", use: "espresso for four" },
      { grinder: "a single-dose grinder", use: "light roasts" },
      { grinder: "an entry-level electric", use: "French press" },
    ],
  },
  {
    forum: "grinders",
    title: "{symptom} after cleaning my grinder",
    text: `Took it apart for the first time, brushed everything, put it back together, and now there's {symptom}.

Did I assemble it wrong?`,
    replies: [
      "Check the burr carrier. If it sits even slightly crooked you get exactly that.",
      "Your zero point moved. Turn it finer until the burrs just touch, then count back up from there.",
      "Run 20 g of old beans through it first. Fresh burrs behave strangely for a day.",
      "Take a photo before you take it apart next time. We have all been there.",
      "Mine did it because of one coffee husk under the burr. Worth another look.",
    ],
    answer: 1,
    thanks: "It was the zero point. Two minutes of work, a whole evening lost.",
    variants: [
      { symptom: "a scraping noise" },
      { symptom: "nothing but powder" },
      { symptom: "a mix of boulders and dust" },
      { symptom: "twice the grind time" },
    ],
  },
  {
    forum: "machines",
    title: "{machine} drops pressure halfway, any ideas?",
    text: `The {machine} is {age} old. Pressure climbs to nine bar and then sinks to five in the middle of the shot.

Descaled last week. Next suspect?`,
    replies: [
      "Descaling loosens bits that end up in the valve. Flush it a few times with clean water before you buy anything.",
      "The gasket is a few euros and dries out after a couple of years. I'd start there.",
      "Try a blind basket. If the pressure holds, the machine is fine and it's your puck.",
      "Does the pump sound different? A change in tone means it's drawing air.",
      "Mine was the hose in the water tank, folded over. Embarrassing but free.",
    ],
    answer: 2,
    thanks:
      "Pressure holds with the blind basket, so it was my puck prep all along. Thank you!",
    variants: [
      { machine: "single boiler", age: "three years" },
      { machine: "heat exchanger", age: "eight years" },
      { machine: "thermoblock", age: "eighteen months" },
      { machine: "lever machine", age: "twenty years" },
    ],
  },
  {
    forum: "machines",
    title: "Kettle question: {feature} or not?",
    text: `My old kettle finally gave up. Do I need {feature}, or is that marketing?

It's for one or two pour-overs in the morning.`,
    replies: [
      "You get used to it in a day and then can't go back.",
      "Not needed. Wait thirty seconds after the boil and you're there.",
      "The spout matters more than anything electronic. Hold it in a shop first.",
      "Buy the one with the shorter cable base. You'll thank me when it's on your counter.",
      "I'd skip {feature} and spend the difference on beans.",
    ],
    variants: [
      { feature: "temperature control" },
      { feature: "a gooseneck" },
      { feature: "a hold function" },
      { feature: "a built-in timer" },
    ],
  },
  {
    forum: "beans",
    title: "Resting {coffee}: how long do you wait?",
    text: `The bag says roasted on Monday. It's {coffee} and I'm impatient.

When do you open yours?`,
    replies: [
      "Two weeks for light, one for dark, and then I cave after four days every time.",
      "Try a cup now and one next week. You'll have your own answer forever.",
      "For filter I barely wait. For espresso I'd give it ten days.",
      "Freeze half when it tastes best. Best habit I picked up here.",
    ],
    variants: [
      { coffee: "a light washed Ethiopian" },
      { coffee: "a medium Guatemalan" },
      { coffee: "an anaerobic Colombian" },
      { coffee: "a Burundi" },
      { coffee: "a decaf" },
    ],
  },
  {
    forum: "beans",
    title: "Tasting notes said {promise}, I got {reality}",
    text: `The bag promised {promise}. I got {reality}, three brews in a row.

Do you ever taste what's printed on the bag?`,
    replies: [
      "Notes are a mood, not a list of ingredients.",
      "Let it cool down. Half of the interesting ones only show up when it's lukewarm.",
      "I taste 'coffee' and sometimes 'nice coffee'. I've been at it for ten years.",
      "Brew it side by side with something else. Differences are much easier than descriptions.",
      "{reality} is honestly a better selling point.",
    ],
    variants: [
      { promise: "blueberry jam", reality: "warm cereal" },
      { promise: "bergamot and jasmine", reality: "black tea" },
      { promise: "milk chocolate", reality: "a cocoa-covered almond" },
      { promise: "red wine", reality: "cherry cough drops" },
      { promise: "candied orange", reality: "toast" },
    ],
  },
  {
    forum: "beans",
    title: "Buying green coffee from {origin}: where do I start?",
    text: `I'd like to try some from {origin} before I commit to a big sack. Smallest amount I can find is {amount}.

How do you store it, and how long does it keep?`,
    replies: [
      "Cool, dark, in the bag it came in. I still use some after a year.",
      "Split {amount} with someone from here. That's how most of us started.",
      "Write down the arrival date. After ten months it starts tasting like paper.",
      "Ask for the moisture number. Under 12 percent and you can stop worrying.",
    ],
    variants: [
      { origin: "Honduras", amount: "5 kg" },
      { origin: "Uganda", amount: "10 kg" },
      { origin: "Peru", amount: "3 kg" },
      { origin: "Yemen", amount: "1 kg" },
    ],
  },
  {
    forum: "roasting",
    title: "Roast log: {coffee}, {result}",
    text: `Batch of {batch}, first crack at {crack}, dropped about a minute later.

Result: {result}. Notes for next time are to start hotter and stop fiddling with the fan.

What would you try?`,
    replies: [
      "Start hotter, yes, but change only that. Two changes and you learn nothing.",
      "First crack at {crack} is early for {batch}. A lower charge would give it time to get sweet.",
      "Cup it again in five days. Mine always taste flat on day one.",
      "Post the curve if you have one, happy to look at it.",
      "The fan is half the roast. Set it once and sit on your hands.",
    ],
    variants: [
      {
        coffee: "Brazil natural",
        batch: "120 g",
        crack: "6:40",
        result: "flat but drinkable",
      },
      {
        coffee: "Kenya peaberry",
        batch: "90 g",
        crack: "5:50",
        result: "bright and a little grassy",
      },
      {
        coffee: "Sumatra",
        batch: "200 g",
        crack: "8:10",
        result: "smoky, and the neighbours noticed",
      },
      {
        coffee: "Colombia washed",
        batch: "150 g",
        crack: "7:20",
        result: "the best one so far",
      },
      {
        coffee: "Ethiopia natural",
        batch: "100 g",
        crack: "6:05",
        result: "uneven, half pale and half perfect",
      },
    ],
  },
  {
    forum: "roasting",
    title: "Smoke in {place}: how do you deal with it?",
    text: `Roasting in {place} and the smoke is getting out of hand past first crack.

Has anyone found something that works without rebuilding the house?`,
    replies: [
      "A box fan in the window blowing out, door open a crack. Ugly, cheap, works.",
      "Smaller batches. Half the beans is much less than half the smoke.",
      "Stop a little earlier. Most of the smoke is the part you don't need.",
      "Tell the neighbours and bring them a bag. Solved mine for good.",
    ],
    variants: [
      { place: "a tiny kitchen" },
      { place: "a garage in winter" },
      { place: "a third-floor flat" },
    ],
  },
  {
    forum: "introductions",
    title: "Hello from {city}!",
    text: `Hi everyone, I've been reading along for {time} and finally made an account.

I mostly drink {drink} and I'm here to {goal}. Happy to be here!`,
    replies: [
      "Welcome! The people here are patient, ask anything.",
      "Hi! Starting with {drink} is how most of us got in. You've been warned.",
      "Welcome! If you want to {goal}, the Brewing section is the place to start.",
      "Hello! There's a good café guide for {city} somewhere in Off-topic.",
      "Welcome aboard. What are you brewing with?",
    ],
    variants: [
      {
        city: "Kraków",
        time: "a few weeks",
        drink: "filter coffee",
        goal: "understand grinders",
      },
      {
        city: "Bergen",
        time: "a month",
        drink: "black coffee from a thermos",
        goal: "make better coffee outdoors",
      },
      {
        city: "Turin",
        time: "a year",
        drink: "moka",
        goal: "defend the moka pot",
      },
      {
        city: "Utrecht",
        time: "two days",
        drink: "flat whites",
        goal: "learn to steam milk",
      },
      {
        city: "Brno",
        time: "ages",
        drink: "espresso",
        goal: "stop buying gear",
      },
      {
        city: "Galway",
        time: "a while",
        drink: "far too much instant",
        goal: "stop drinking instant",
      },
      {
        city: "Málaga",
        time: "a week",
        drink: "iced lattes",
        goal: "make iced lattes at home",
      },
      {
        city: "Tartu",
        time: "one evening",
        drink: "batch brew",
        goal: "try roasting",
      },
    ],
  },
  {
    forum: "offtopic",
    title: "Your {thing}, please",
    text: `Rainy weekend here, so: what's your {thing}?

I'll go first: {mine}.`,
    replies: [
      "Easy: anything I didn't have to make myself.",
      "Mine changes every month, ask me again in January.",
      "{mine} is a strong opening. I have nothing to beat it.",
      "The quiet ten minutes before anyone else is awake.",
      "This is going to cost me money, isn't it?",
      "Saving this thread for the next rainy weekend.",
    ],
    variants: [
      { thing: "favourite coffee book", mine: "a stained barista manual" },
      {
        thing: "most useless coffee gadget",
        mine: "a frother shaped like a cow",
      },
      { thing: "perfect Sunday breakfast", mine: "cardamom buns and a Chemex" },
      { thing: "best café soundtrack", mine: "anything with a double bass" },
      { thing: "worst coffee disaster", mine: "a French press on a white rug" },
      {
        thing: "proudest cheap find",
        mine: "a two-euro kettle that still works",
      },
    ],
  },
  {
    forum: "offtopic",
    title: "Coffee and {topic}: what goes with what?",
    text: `We're putting together an evening about coffee and {topic}. Three coffees, three pairings.

Which ones would you put next to each other?`,
    replies: [
      "Something sour with something fat. Works for {topic} and for life.",
      "Keep one of them boring, people need a break in the middle.",
      "Smaller cups than you think. Nobody sleeps after three full ones.",
      "I did this last year: start light, end dark, and hand out water.",
    ],
    variants: [
      { topic: "cheese" },
      { topic: "chocolate" },
      { topic: "sourdough" },
      { topic: "board games" },
    ],
  },
];

/** The week everyone brews the same coffee; the first thread starts it. */
export const BREW_ALONG_THREADS: readonly ShowcaseThread[] = [
  {
    forum: "brewing",
    title: "Community brew-along: one coffee, one week, your recipe",
    text: `Same washed Colombian for everyone, this week only. Brew it however you like and post **what you brewed with, the recipe and one honest sentence** about the cup.

- Any brewer, any grinder.
- Bad cups count. They're the most useful ones.
- Questions get their own topic, so this one stays readable.

At the end of the week we compare notes.`,
    replies: [
      "V60, 15 g to 250 g, 2:50. Honest sentence: better than I deserve before work.",
      "Moka pot, medium heat, off the stove at the first gurgle. Tastes like toffee.",
      "Espresso, 18 g in, 42 g out, 29 seconds. Orange peel, then a long nothing.",
      "French press, four minutes, no stirring. Heavy and a bit dull, my fault.",
      "AeroPress upside down, 14 g, 200 g. Nearly dropped it, tasted great.",
      "Chemex for three. The guest who doesn't like coffee asked for seconds.",
      "Cold brew, 1:8, 16 hours. Wrong coffee for it, no regrets.",
      "Batch brewer with double the coffee. Office approved.",
      "Same recipe as the first reply, one step coarser. Sweeter, less clear.",
      "Cloth filter from my grandmother. Smooth, and it took all morning.",
      "Switch, two minutes closed, then open. My favourite this week.",
      "Turkish, because somebody had to. Loud.",
      "Second try with the moka pot, lower heat. Now I get what the toffee was about.",
      "Lungo by accident, kept on purpose.",
      "V60 again with softer water. The biggest difference of the week for me.",
      "Siphon. Took twenty minutes, looked like chemistry, tasted like tea.",
      "Espresso at 1:3. This is how I'm drinking it from now on.",
      "French press again, stirred this time. Night and day.",
    ],
    variants: [{}],
  },
  {
    forum: "filter",
    title: "Brew-along: which V60 recipe are you using?",
    text: "I keep getting a thin cup with the brew-along coffee. 15 g to 250 g, three pours. What are the rest of you doing?",
    replies: [
      "Two pours and a finer grind. It wants more contact than you'd think.",
      "16 g instead of 15 g. Sounds silly, works.",
      "Same here until I used hotter water, right off the boil.",
      "Bloom for a full minute, it degasses like crazy.",
    ],
    answer: 0,
    thanks: "Two pours it is. Posted the result in the main thread!",
    variants: [{}],
  },
  {
    forum: "espresso",
    title: "Brew-along on espresso: mine runs in 15 seconds",
    text: "The brew-along coffee gushes, even two steps finer than my usual blend. Anyone got it under control as espresso?",
    replies: [
      "It's lighter than it looks. Go four or five steps finer, not two.",
      "Up the dose by a gram and it calms down.",
      "Mine took until the third day after opening the bag.",
      "1:3 in 25 seconds and I stopped fighting it. Delicious.",
    ],
    answer: 0,
    thanks: "Five steps finer. I would never have dared. 28 seconds now!",
    variants: [{}],
  },
  {
    forum: "grinders",
    title: "Brew-along grind sizes, all in one place",
    text: "Can we collect settings? Post your grinder and the number that worked for the brew-along coffee, so nobody has to start from zero.",
    replies: [
      "Small conical, 22 clicks for V60, 14 for the moka pot.",
      "Flat burrs, 6.5 for filter. Slightly finer than my usual coffee.",
      "Hand grinder, two full turns plus three clicks for French press.",
      "Blade grinder, twelve seconds and hope.",
      "Conical here too, but 24 clicks. Yours may be worn in more than mine.",
    ],
    variants: [{}],
  },
  {
    forum: "beans",
    title: "What do you taste in the brew-along coffee?",
    text: "Before anyone reads the bag: what do you taste? I get caramel, and something green in the finish.",
    replies: [
      "Orange and brown sugar. Nothing green here.",
      "Green would be under-extracted, try it finer.",
      "Caramel, yes. And a bit of plum once it cools.",
      "Toast. I always get toast.",
      "The bag says panela and mandarin. We did rather well!",
    ],
    variants: [{}],
  },
  {
    forum: "coldbrew",
    title: "Brew-along, but iced?",
    text: "It's far too warm for hot coffee here. Has anyone tried the brew-along coffee over ice?",
    replies: [
      "Flash brew: 20 g, 180 g hot water onto 120 g ice. Very orange.",
      "Shaken espresso with it was the best drink of my week.",
      "Cold brew was dull, flash brew was brilliant.",
    ],
    variants: [{}],
  },
  {
    forum: "machines",
    title: "Moka pot brew-along: how do you stop the sputtering?",
    text: "Making the brew-along coffee in a moka pot. The end always sputters and turns bitter. Heat is already low.",
    replies: [
      "Start with hot water in the base and take it off the moment the flow turns pale.",
      "Run the base under cold water to stop it dead.",
      "Don't tamp, just level it. Tamping makes it choke, then spit.",
      "Fill the basket completely. A half-full one always sputters.",
    ],
    answer: 0,
    thanks: "Hot water start and off early. No sputter at all this morning.",
    variants: [{}],
  },
  {
    forum: "brewing",
    title: "Brew-along with hard water, am I out?",
    text: "Everyone writes about fruit and I taste chalk. Is it worth joining with hard tap water?",
    replies: [
      "Join with one litre of soft bottled water. That's enough for the week.",
      "Post the chalk version too, it's a useful comparison!",
      "Half tap, half distilled rescued mine.",
    ],
    answer: 0,
    thanks: "One bottle of water later: mandarin. I'm in.",
    variants: [{}],
  },
  {
    forum: "offtopic",
    title: "Brew-along leaderboard: best mug photo",
    text: "Unofficial category. Describe the mug you used for the brew-along, extra points for chips and history.",
    replies: [
      "Enamel camping mug, survived two bears and a dishwasher.",
      "A conference mug from a company that no longer exists.",
      "My daughter painted it. It says DAD, with the first D backwards.",
      "Plain white. I'm here for the coffee.",
    ],
    variants: [{}],
  },
  {
    forum: "filter",
    title: "Brew-along: does pouring height really matter?",
    text: "Read the main thread and half of you pour from high up, half from right above the bed. Same coffee, so: who's right?",
    replies: [
      "Tried both back to back. High is livelier, low is sweeter.",
      "Low, unless your grinder makes no fines at all.",
      "High for the bloom, low afterwards. Ha.",
    ],
    variants: [{}],
  },
  {
    forum: "beans",
    title: "Brew-along week two: which coffee next?",
    text: "This was fun. If we do it again, which coffee should we all brew? One suggestion each, please.",
    replies: [
      "Something natural. Let's scare the espresso people.",
      "A decaf. I'm serious, it would teach us more than anything.",
      "The cheapest supermarket bag we can find, blind.",
      "Kenyan, please, please.",
      "An old favourite blend, so nobody can hide behind the origin.",
    ],
    variants: [{}],
  },
  {
    forum: "brewing",
    title: "Brew-along results: what we learned",
    text: `Thanks to everyone who posted! What I took away from reading all of it:

1. Water changed more than any recipe.
2. Most of us grind too coarse for light coffee.
3. The worst cups got the best answers.

What did you learn?`,
    replies: [
      "That I've been grinding too coarse for four years.",
      "That a cloth filter beats half my shelf.",
      "Water. I'm mixing my own now, there's no way back.",
      "That I can drink the same coffee for a week and not get bored.",
      "Can we make this a monthly thing?",
    ],
    variants: [{}],
  },
];

/** Topics nobody wanted: they get reported, and staff hide them. */
export const SPAM_THREADS: readonly { text: string; title: string }[] = [
  {
    title: "Barista jobs from home, start today",
    text: "Earn money while you drink coffee! No experience needed, places are limited. Write to me for the registration link.",
  },
  {
    title: "Original capsules, unbeatable prices",
    text: "Best original capsules, 1000 pieces for the price of 100. We deliver everywhere, order today and get a free mug.",
  },
  {
    title: "This coffee melts fat in 7 days",
    text: "Doctors are surprised by this slimming coffee. Drink it twice a day and see the result in one week. Message me to order.",
  },
  {
    title: "Investment club for coffee fans",
    text: "Coffee prices are rising and our members profit every day. Guaranteed return, small deposit, ask me how to join.",
  },
  {
    title: "Premium grinder giveaway - only shipping to pay",
    text: "We are giving away 50 premium grinders. You only pay for shipping. Send your address and card details in a private message.",
  },
  {
    title: "Buy followers for your café page",
    text: "Real followers for your café in 24 hours. Packages from 500 to 50000, discount for forum members.",
  },
  {
    title: "Cheap watches, bags and espresso cups",
    text: "Top quality copies, nobody will notice. Large choice, payment on delivery, write for the catalogue.",
  },
];

/** Replies over the line, posted in ordinary threads. */
export const RUDE_REPLIES: readonly string[] = [
  "If you need to ask this, maybe go back to instant and leave the forum to people who can taste.",
  "Another beginner thread. Do you people never use the search?",
  "What a ridiculous setup. You clearly have more money than sense.",
  "Nobody cares about your grandmother's filter. Post something useful or don't post.",
  "You have no idea what you're talking about, as usual.",
  "Imagine being this wrong about water and still giving advice.",
];

/** What members tell the moderators, per report reason. */
export const REPORT_NOTES: Readonly<Record<string, readonly string[]>> = {
  abusive: [
    "Rude to a new member for no reason.",
    "This is a personal attack, not an opinion.",
    "Third time this person talks down to someone this week.",
    "Please have a look, the tone is getting worse.",
  ],
  other: [
    "Asks people to send card details in a private message.",
    "I think this belongs in a different section, the author asked for help there too.",
    "Looks like a second account of somebody who was warned before.",
    "The advice about opening the boiler is dangerous, please check it.",
  ],
  rule_violation: [
    "Selling gear outside the marketplace threads.",
    "Same question posted three times today.",
    "Completely off topic for this thread.",
    "Links to a shop in every reply.",
  ],
  spam: [
    "Advertising, nothing to do with coffee.",
    "Same text was posted elsewhere yesterday.",
    "Obvious spam.",
    "New account, first post is an ad.",
  ],
};

/** What staff write when they close a report. */
export const RESOLUTION_NOTES: Readonly<Record<string, readonly string[]>> = {
  action_taken: [
    "Hidden, and the author has been told why.",
    "Removed from the thread and noted on the account.",
    "Handled. Thanks for the quick report.",
  ],
  duplicate: [
    "Already handled in an earlier report about the same post.",
    "Same post, same reason as the report before.",
  ],
  no_violation: [
    "Blunt, but within the guidelines.",
    "Read it twice: a disagreement, not an attack.",
    "The post is fine where it is.",
    "The author sorted it out with the other member already.",
  ],
};
