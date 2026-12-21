import LICENSES from './generated/licenses.json';
import { checkLicensesUpToDate, readRepoFile } from './testing/repoFiles';

describe('bundled licence notices (Settings → Licences)', () => {
  const all = LICENSES.groups.flatMap((g) => g.items);

  it('is up to date with licenses/, the font licences and package.json', () => {
    expect(() => checkLicensesUpToDate()).not.toThrow();
  });

  it('carries the full text of every word-list and font notice shipped in the repo', () => {
    const full = readRepoFile;
    const texts = new Set(all.map((n) => n.text));
    for (const file of ['licenses/SCOWL-Copyright.txt', 'licenses/12dicts-and-AGID.txt', 'licenses/LDNOOBW-CC-BY-4.0.txt']) {
      expect(texts.has(full(file))).toBe(true);
    }
    for (const font of ['Sora', 'Inter', 'Fraunces']) {
      expect(texts.has(full(`assets/fonts/licenses/${font}-OFL.txt`))).toBe(true);
    }
    // SCOWL's sub-source notices must survive (Moby, WordNet, ENABLE, UKACD…).
    const scowl = all.find((n) => n.id === 'scowl')?.text ?? '';
    for (const sub of ['Moby', 'WordNet', 'ENABLE', 'UKACD']) expect(scowl).toContain(sub);
  });

  it('lists every runtime dependency with a non-empty licence text', () => {
    const deps = Object.keys(JSON.parse(readRepoFile('package.json')).dependencies as Record<string, string>);
    for (const dep of deps) {
      const notice = all.find((n) => n.id === `npm-${dep}`);
      expect(notice?.text.length).toBeGreaterThan(200);
    }
  });
});
