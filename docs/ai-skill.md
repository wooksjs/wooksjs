# AI Skill

A skill is a short reference that a coding agent, such as Claude Code, Cursor or Codex, loads when it needs it. The skill for Wooks covers all packages of this site: HTTP, WebSocket, command line, workflows, tools for AI assistants, and composables of your own.

Run this in the folder of your project:

```bash
npx skills add wooksjs/wooksjs
```

The command asks for which agents it should install the skill. Restart the agent afterwards.

You do not have to call the skill. The agent loads it when your task is about Wooks, and reads only the parts that this task needs.

If you use [Moost](https://moost.org/moost/what) on top of Wooks, install its skill too:

```bash
npx skills add moostjs/moostjs
```

For agents without skills there is the whole documentation as text: [llms.txt](https://wooks.moost.org/llms.txt) lists the pages, and [llms-full.txt](https://wooks.moost.org/llms-full.txt) has them in one file. More about skills is on [skills.sh](https://skills.sh).
