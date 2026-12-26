import { launch, newWorkspace, stamp, BASE } from "./helpers.mjs";
const shot = process.argv[2];
const { browser, person, problems } = await launch();
try {
  const id = stamp();
  const asha = await person("Asha Rao", `asha.${id}@example.com`);
  await asha.goto(BASE); if (shot) await asha.screenshot({ path: `${shot}/landing.png` });
  const wid = await newWorkspace(asha, "Northwind Studio");
  await asha.getByRole("link", { name: /^Tasks/ }).waitFor();
  await asha.getByRole("button", { name: "New task" }).first().click();
  await asha.getByLabel("Task title").fill("Write launch brief");
  await asha.getByRole("button", { name: "Create task" }).click();
  await asha.getByText("Task created").waitFor();
  if (shot) await asha.screenshot({ path: `${shot}/shell.png` });
  await asha.keyboard.press("Control+k");
  await asha.getByRole("combobox", { name: "Search the workspace" }).fill("launch");
  await asha.getByRole("option", { name: /Write launch brief/ }).waitFor();
  if (shot) await asha.screenshot({ path: `${shot}/search.png` });
  console.log("OK", wid);
} catch (e) { console.log("FAIL", e.message.slice(0, 1500)); process.exitCode = 1; }
console.log(problems.length ? `PROBLEMS\n${[...new Set(problems)].join("\n")}` : "no console errors");
await browser.close();
