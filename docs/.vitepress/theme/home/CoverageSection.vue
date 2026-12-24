<script setup lang="ts">
import SectionHead from './SectionHead.vue'

/** The strongest of each kind, and the page that leads to the rest. */
type Link = [text: string, href: string]
const GROUPS: Array<[title: string, all: string, links: Link[], note?: string]> = [
    [
        'HTTP',
        '/webapp/',
        [
            ['Regex and wildcard routes', '/webapp/routing'],
            ['Status, headers, cookies', '/webapp/composables/response'],
            ['Compression', '/webapp/compression'],
            ['Static files', '/webapp/static'],
            ['Proxy', '/webapp/proxy'],
            ['Call your API in-process', '/webapp/fetch'],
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
        'experimental',
    ],
    [
        'CLI',
        '/cliapp/',
        [
            ['Commands with arguments', '/cliapp/routing'],
            ['Options', '/cliapp/options'],
            ['Help for each command', '/cliapp/cli-help'],
        ],
    ],
    [
        'Workflows',
        '/wf/',
        [
            ['Pause for input, resume later', '/wf/input-and-resume'],
            ['Conditions and loops', '/wf/flows#loops'],
            ['Resume by form or email', '/wf/outlets'],
            ['Start one from a request', '/wf/http-integration'],
        ],
    ],
    [
        'Core',
        '/wooks/',
        [
            ['Types without casts', '/wooks/type-safety'],
            ['Events of your own', '/wooks/advanced/custom-context'],
            ['An adapter of your own', '/wooks/advanced/wooks-adapter'],
            ['Locale of the request', '/webapp/locale'],
        ],
    ],
]
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead title="What else you get." />
            <div class="groups show">
                <div v-for="[title, all, links, note] in GROUPS" :key="title">
                    <h3>
                        {{ title }}<small v-if="note">{{ note }}</small>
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
    padding-bottom: 10px;
    border-bottom: 3px solid var(--vp-c-brand-1);
    font-size: 20px;
    font-weight: 760;
}
small {
    margin-left: 8px;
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
        grid-template-columns: repeat(5, minmax(0, 1fr));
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
