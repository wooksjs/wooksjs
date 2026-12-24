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

const format = (value: number) => value.toLocaleString('en-US')
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                title="Close behind Fastify."
                line="Requests per second, for a weighted mix of 20 request kinds on a SaaS API."
                more="/benchmarks/wooks-http"
                about="the benchmark, and where others are faster"
            />
            <div>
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
                    December 2026 on an M4 MacBook Air: Wooks 0.8.11, Fastify 5.12.8, Hono 4.13.23, h3 2.0.8, Express 5.3.0.
                    With simulated Redis calls, Fastify has 1.11 times the throughput of Wooks.
                </p>
            </div>
        </div>
    </section>
</template>

<style scoped>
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
