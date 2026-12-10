# CLI-run scenarios

- Run the program via its real entry point as a user would (the command documented in `project.md` / README).
- Use a temporary working directory and temporary input files; never point at real user data.
- Assert exit code, stdout/stderr content, and produced files/side effects.
- Cover: valid invocation, missing/invalid arguments (non-zero exit + helpful message), help output if an AC touches it, edge inputs (empty, large, unicode where relevant).
- Keep tests portable: avoid shell-specific syntax inside test code; spawn the process from the test runner where possible.
- Evidence: command line, exit code, trimmed output.
