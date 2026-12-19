# Listening for studio notes

The agent that builds a lab's rounds listens for its notes. Every send from Prontend Studio goes to
that agent: Send notes, a pick, an approval, Mark final, and Approve and send. The user sets nothing
up, and pastes nothing.

The studio first saves each send in the lab's `notes/queue/`, so a note is never lost. It then hands
the note to the agent that listens for the lab. When no agent listens, the note waits in the queue,
and the next agent to listen gets it at once.

## Listen after each build and each note

After each round you build, the first one included, and after you handle each studio note, run:

```bash
node <design-loop>/scripts/inbox.mjs <lab folder>
```

`<lab folder>` is `.design-lab/<screen>`, `.blockout/<image>` or `.storyboard/<video>`. You can run
it as often as you like: a second run from the same chat changes nothing. When it prints notes, the
studio saved them while no one listened. Apply them now, as [studio notes](../SKILL.md#studio-notes).

### In a chat in Orca

This covers Claude Code and Codex in an Orca chat. Run the command as a plain command, not in the
background. It records this chat as the lab's listener and returns at once:

```
Listening for studio notes on .design-lab/billing in this chat. Prontend Studio sends each note here as a message, also after this turn ends; nothing keeps running meanwhile.
```

From then on, the studio server sends each note to this chat with `orca agent send`. The note arrives
as a new message, even after your turn has ended. Waiting costs no turns. If the chat is busy, the note
waits behind the current turn.

### Anywhere else

This covers Claude Code in a terminal and a terminal agent in Orca. Run the command in the
background. In Claude Code, that is Bash with `run_in_background` and a timeout of `7200000`. It waits
up to 110 minutes and writes a heartbeat into `inbox.js`, so the studio knows it listens. It ends as
soon as a note is there and prints it, and that wakes you. Its last line tells you what to do next:

- `No studio notes in 110 minutes.` Start it again in the background. Do it in one quiet turn whose
  final message is only `NO_REPLY`. If the Mac slept, it may end sooner and give the minutes it
  waited.
- `Already listening: an inbox.mjs waits for studio notes on …` Do nothing.
- `Stopped listening for studio notes on …` Do not start it again. Reply only `NO_REPLY`.

Codex outside Orca has no background command that wakes it, so notes wait in `notes/queue/`. When the
user says they sent notes, run `inbox.mjs`. It prints what the studio saved and ends at once.

## A note in your chat

A message from Prontend Studio starts with the studio's own first line, such as `Design notes from the
design-loop studio.`. It ends with three lines: `Lab folder:`, `Repo:` and `Saved to <file>`. One chat
may listen for several labs, so the lines name the lab. Work in that repo, on that lab: apply the
message as studio notes, as the lab's skill says. Then run `inbox.mjs` for the lab again.

## Stop listening

Stop once the piece is final, after its final export, or once you hand it to another agent:

```bash
node <design-loop>/scripts/inbox.mjs <lab folder> --stop
```

A note sent after that waits in `notes/queue/` until an agent listens again. The agent you hand off to
runs `inbox.mjs` itself, and listens in your place.

A lab has one listener. The chat that ran `inbox.mjs` last listens. A chat that listens stops an
`inbox.mjs` waiting in the background, and an `inbox.mjs` that starts to wait takes over from a chat.

## A round that is already open

An agent with a round already open starts to listen with this one command, run from its chat:

```bash
node <design-loop>/scripts/inbox.mjs <lab folder>
```

It prints any notes the studio saved for the lab in the meantime.

## What the user sees

While an agent listens, the status bar reads « Your agent is listening », or the agent's name, such
as « Scout is listening ». While none does, it reads « Your agent isn't listening now ». After a send,
it reads « Your note is saved; your agent gets it when it listens again ». The studio copies the
message for the user to paste only when it cannot reach the studio server on the Mac.
