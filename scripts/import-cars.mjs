// Car photos for the inbox assistant (app/lib/server/carPhotos.js).
//   node scripts/import-cars.mjs "C:/Users/.../Desktop/cars"
// One folder per car, named "PLATE model owner", e.g.
//   "NK-019-SH ford fusion ნიკუშასი"      someone else's car
//   "GT-999-RP toyota camry გელასი (ჩემი)"  (ჩემი) = the manager's own car
// Run it again after adding, renaming or removing a folder, then deploy: it
// rewrites public/car-photos/ and app/lib/server/cars.json completely.
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = process.argv[2];
if (!source) throw new Error("Usage: node scripts/import-cars.mjs <folder with one folder per car>");
const OUT = path.join(root, "public", "car-photos");

const TYPES = [
  ["sprinter", /sprinter|სპრინტერ/i],
  ["jeep", /jeep|wrangler|suv|4x4|pajero|prado|land ?cruiser|delica|ჯიპ/i],
  ["minivan", /minivan|vito|viano|v-class|sienna|alphard|მინივენ/i],
  ["sedan", /sedan|camry|fusion|prius|corolla|sonata|elantra|e-class|სედან/i],
];
const title = (s) => s.replace(/toytota/gi, "toyota").replace(/\b[a-z]/g, (c) => c.toUpperCase());

function parse(folder) {
  const plate = /^([A-Z]{2}-?\d{3}-?[A-Z]{2})\b/i.exec(folder)?.[1]?.toUpperCase();
  if (!plate) throw new Error(`No plate number at the start of the folder name: ${folder}`);
  const rest = folder.slice(plate.length).trim();
  const type = TYPES.find(([, re]) => re.test(rest))?.[0];
  if (!type) throw new Error(`Unknown car type (add the model to TYPES): ${folder}`);
  const name = title(rest.replace(/\([^)]*\)/g, " ").replace(/[^\x20-\x7e]+/g, " ").replace(/\s+/g, " ").trim());
  const mine = /\(\s*ჩემი\s*\)/.test(rest);
  const owner = mine ? "" : (rest.replace(/\([^)]*\)/g, " ").match(/[\u10d0-\u10ff]{3,}/g) || []).join(" ");
  return { plate, name, type, mine, owner };
}

const folders = (await readdir(source, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const plans = folders.map((folder) => ({ folder, car: parse(folder) }));
await rm(OUT, { recursive: true, force: true });
const cars = await Promise.all(
  plans.map(async ({ folder, car }) => {
    const dir = path.join(OUT, car.plate.toLowerCase());
    await mkdir(dir, { recursive: true });
    const files = (await readdir(path.join(source, folder))).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
    if (!files.length) throw new Error(`No photos in ${folder}`);
    // JPEG, because WhatsApp takes no WebP photos; sharp drops the metadata (GPS).
    await Promise.all(files.map((f, i) => sharp(path.join(source, folder, f)).rotate().resize(1280, 1280, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80, mozjpeg: true }).toFile(path.join(dir, `${i + 1}.jpg`))));
    return { ...car, photos: files.length };
  })
);
// Other people's cars first, the manager's own after them.
cars.sort((a, b) => Number(a.mine) - Number(b.mine) || a.plate.localeCompare(b.plate));
await writeFile(path.join(root, "app", "lib", "server", "cars.json"), `${JSON.stringify(cars, null, 2)}\n`);
console.table(cars);
