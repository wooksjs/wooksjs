<script setup lang="ts">
import SectionHead from './SectionHead.vue'

/** The strongest of each kind, and the page that leads to the rest. */
type Link = [text: string, href: string]
const GROUPS: Array<[title: string, all: string, links: Link[]]> = [
    [
        'HTTP',
        '/webapp/',
        [
            ['Routes with patterns and wildcards', '/webapp/routing'],
            ['Status, headers, cookies', '/webapp/composables/response'],
            ['Compressed responses', '/webapp/compression'],
            ['Static files', '/webapp/static'],
            ['Proxy to another server', '/webapp/proxy'],
            ['Call your routes from server code', '/webapp/fetch'],
        ],
    ],
    [
        'WebSocket',
        '/wsapp/',
        [
            ['Rooms and broadcasts', '/wsapp/rooms'],
            ['A client that reconnects', '/wsapp/client#reconnection'],
            ['Test helpers', '/wsapp/testing'],
        ],
    ],
    [
        'CLI',
        '/cliapp/',
        [
            ['Commands with arguments', '/cliapp/routing'],
            ['Options and flags', '/cliapp/options'],
            ['--help for each command', '/cliapp/cli-help'],
        ],
    ],
    [
        'Workflows',
        '/wf/',
        [
            ['Pause for input, resume later', '/wf/input-and-resume'],
            ['Conditions and loops', '/wf/flows#loops'],
            ['Continue by web form or email', '/wf/outlets'],
            ['Start a workflow from a request', '/wf/http-integration'],
        ],
    ],
    [
        'MCP',
        '/mcp/',
        [
            ['Tools for AI assistants', '/mcp/'],
            ['Show a tool only to some users', '/mcp/#who-can-call-what'],
            ['Progress of long work', '/mcp/#long-work'],
        ],
    ],
    [
        'For all of them',
        '/wooks/',
        [
            ['TypeScript types built in', '/wooks/type-safety'],
            ['Trace each event', '/wooks/observability'],
            ['Write your own adapter', '/wooks/advanced/wooks-adapter'],
            ['The user’s language', '/webapp/locale'],
        ],
    ],
]
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead title="What else you get." />
            <div class="groups show">
                <div v-for="[title, all, links] in GROUPS" :key="title">
                    <h3>
                        {{ title }}
                    </h3>
                    <ul>
                        <li v-for="[text, href] in links" :key="text">
                            <a :href="href">{{ text }}</a>
                        </li>
                    </ul>
                    <p class="links">
                        <a :href="all"
                            >See all<span class="visually-hidden"> of {{ title }}</span></a
                        >
                    </p>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.groups {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 32px 28px;
}
h3 {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 8px;
    padding-bottom: 10px;
    border-bottom: 3px solid var(--vp-c-brand-1);
    font-size: 20px;
    font-weight: 760;
}
small {
    color: var(--accent);
    font-size: 12.5px;
    line-height: 1;
    font-weight: 650;
    letter-spacing: 0;
}
ul {
    margin: 10px 0 0;
    padding: 0;
    list-style: none;
}
li {
    margin: 0;
}
li a {
    display: block;
    padding: 4px 0;
    font-size: 15.5px;
    line-height: 1.45;
}
li a:hover {
    color: var(--vp-c-brand-1);
    text-decoration: underline;
    text-underline-offset: 4px;
}
.links {
    margin: 10px 0 0;
    font-size: 15px;
}
@media (min-width: 960px) {
    .groups {
        grid-template-columns: repeat(3, minmax(0, 1fr));
    }
}
@media (max-width: 639px) {
    .groups {
        column-gap: 20px;
    }
    li a {
        font-size: 14px;
    }
}
</style>
