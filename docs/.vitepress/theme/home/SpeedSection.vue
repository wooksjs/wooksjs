<script setup lang="ts">
import SectionHead from './SectionHead.vue'

/** The traffic mix of /benchmarks/wooks-http: keep both the same. */
const RESULTS = [
    ['Fastify', 131034],
    ['Wooks', 128172],
    ['Hono', 107889],
    ['h3', 96037],
    ['Express', 66498],
] as const

const POINTS = [
    'Any function reads the request itself, without req as a parameter',
    'Cookies and the body are parsed only when you ask for them, and never twice',
    'Logic that is not tied to HTTP works for WebSocket, CLI and workflows too',
]

const format = (value: number) => value.toLocaleString('en-US')
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                title="Nearly as fast as Fastify."
                line="For about 2% fewer requests per second in this test, you get more than a fast server:"
            >
                <template #points>
                    <ul>
                        <li v-for="point in POINTS" :key="point">{{ point }}</li>
                    </ul>
                </template>
                <a href="/benchmarks/wooks-http">See the whole benchmark</a>
            </SectionHead>
            <div>
                <p class="chart">Requests per second for a mix of 20 typical API requests</p>
                <dl>
                    <div v-for="[name, value] in RESULTS" :key="name" :class="{ wooks: name === 'Wooks' }">
                        <dt>{{ name }}</dt>
                        <dd>
                            <i :style="{ width: `${(value / RESULTS[0][1]) * 100}%` }"></i>
                            <b>{{ format(value) }}</b>
                        </dd>
                    </div>
                </dl>
                <p>
                    Common requests count more in the mix. Measured in December 2026 on an M4 MacBook Air: Wooks 0.8.11, Fastify 5.12.8, Hono 4.13.23, h3 2.0.8, Express 5.3.0.
                    When the signed-in requests also make a simulated Redis call, Fastify handles 1.11 times as many
                    requests as Wooks.
                </p>
            </div>
        </div>
    </section>
</template>

<style scoped>
ul {
    display: grid;
    gap: 8px;
    margin: 14px 0 6px;
    padding: 0;
    list-style: none;
}
li {
    position: relative;
    margin: 0;
    padding-left: 30px;
    font-size: 17px;
    line-height: 1.45;
}
li::before {
    content: '';
    position: absolute;
    top: 0.32em;
    left: 6px;
    width: 8px;
    height: 14px;
    border: solid var(--accent);
    border-width: 0 3px 3px 0;
    rotate: 42deg;
}
.landing .chart {
    margin: 0 0 16px;
    color: var(--vp-c-text-1);
    font-size: 16px;
    font-weight: 650;
}
dl {
    display: grid;
    gap: 12px;
    margin: 0;
}
dl div {
    display: grid;
    gap: 4px 16px;
}
dt {
    font-size: 16px;
    font-weight: 650;
}
dd {
    display: grid;
    grid-template-columns: 1fr 5em;
    align-items: center;
    gap: 14px;
    margin: 0;
}
i {
    height: 26px;
    border-radius: 6px;
    background: #8dbdd8;
}
b {
    font-size: 17px;
    font-variant-numeric: tabular-nums;
    text-align: right;
}
.wooks i {
    background: #ff9e2d;
}
.wooks :is(dt, b) {
    color: var(--accent);
    font-weight: 800;
}
p {
    margin: 18px 0 0;
    color: var(--vp-c-text-2);
    font-size: 14.5px;
    line-height: 1.5;
}
@media (min-width: 640px) {
    dl div {
        grid-template-columns: 6em 1fr;
        align-items: center;
    }
}
</style>
