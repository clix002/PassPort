const COMMIT_TYPES = [
	"feat",
	"fix",
	"chore",
	"docs",
	"refactor",
	"style",
	"test",
	"perf",
	"build",
	"ci",
] as const;

const CONVENTIONAL_PATTERN = new RegExp(
	`^(${COMMIT_TYPES.join("|")})(\\([a-z0-9._-]+\\))?!?: .{3,}$`,
);
const GIT_AUTO_PATTERN = /^(Merge |Revert "|Initial commit)/;

const msgFilePath = Bun.argv[2];
if (!msgFilePath) {
	console.error("Missing commit message file path");
	process.exit(1);
}

const raw = await Bun.file(msgFilePath).text();
const firstLine = raw.trim().split("\n")[0]?.trim() ?? "";

if (CONVENTIONAL_PATTERN.test(firstLine) || GIT_AUTO_PATTERN.test(firstLine)) {
	process.exit(0);
}

console.error(`
✖ Mensaje de commit inválido: "${firstLine}"

Usa Conventional Commits: <tipo>(alcance opcional): <descripción (mín. 3 chars)>
Tipos válidos: ${COMMIT_TYPES.join(", ")}
`);
process.exit(1);
