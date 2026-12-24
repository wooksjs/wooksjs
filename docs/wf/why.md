# Why Workflows

Some processes cannot run from start to end in one go: they wait for people, and their order depends on the answers. This page says what goes wrong without a workflow, and when another tool is the better choice.

## The problem

Take a login. A password, and you are in. Then the exceptions come:

```
login → code from the phone → done
login → password expired → new password → code from the phone → done
login → forgotten password → email → new password → code from the phone → done
```

Each request brings only one answer. So the server has to know where the user is, and what comes next. Usually this knowledge ends up in flags:

```ts
if (needsCode && !codeChecked) { … }
if (passwordExpired && !newPasswordSet) { … }
if (forgotPassword && emailSent && !cameFromEmail) { … }
```

- **Nobody sees the process.** The order of the steps is spread over routes and conditions.
- **Each new branch touches the old ones.** A forgotten combination of flags is a way around the login.
- **Waiting is written by hand** every time: store something, find it again, check that it has not expired or been used.

The same happens in a checkout, a sign-up, an approval or a setup wizard.

## What is different

The process is a list that you can read from top to bottom:

```ts
wf.flow('login', [
  'password',
  { condition: (login) => login.passwordExpired, steps: ['new-password'] },
  { condition: (login) => login.usesPhone, steps: ['send-code', 'check-code'] },
  'open-session',
])
```

- **A new branch is a new line.** The other steps do not change, and several flows can share a step.
- **The place in the process is kept for you.** A client cannot jump to a step: it only sends an answer, and the waiting step gets it.
- **Waiting is built in.** A step asks, the run stops, and you get a small JSON state. It can go on a week later, on another server.
- **Forms and email links are ready to use.** [One route](./outlets) serves a process with many forms, with tokens, expiry and storage.
- **It does not depend on HTTP.** The same flow runs from a route, a command, a job or a test.

## When to use one

- A process waits for answers from people or other systems.
- Its order depends on data, and more branches will come.
- Several processes share the same steps.

## When not to

- **The work runs from start to end in one go.** An ordinary function is simpler.
- **It must survive a crash in the middle.** You get the state only when a run waits. If the process stops while steps are running, that run is lost. [Temporal](https://docs.temporal.io/workflows) records each step and goes on after a crash. In return, you need its server and your own workers.
- **Something must run later or again by itself.** Nothing wakes up a waiting run: a request or your own job resumes it. For timers, delays and automatic retries use a job queue, for example [BullMQ](https://docs.bullmq.io/). A job can resume a run.
- **Things happen in any order.** A flow is a list and waits at one place. For something that reacts to many different events at any time, a state machine such as [XState](https://stately.ai/docs/persistence) fits better. It can store its state as well.
- **Users should build their own processes.** Conditions and steps can be written as text, but this text runs as JavaScript in your process. See the [warning](./steps#string-handlers).

## Next steps

- [Quick Start](./quick-start): a run that waits, in five minutes.
- [Forms over HTTP](./outlets): a checkout with several forms on one route.
