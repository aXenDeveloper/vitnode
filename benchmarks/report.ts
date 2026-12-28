const label = Bun.argv[2];
const path = process.env.RESULTS + "/" + label;
const metrics = await Bun.file(path + ".json").json();
console.log(label, metrics.checks?.values);
