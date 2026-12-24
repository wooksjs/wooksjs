<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
const status = () => {
  const { id } = ‹own|useRouteParams<{ id: string }>().params›
  return { id, status: ORDERS[id] }
}

http.get('/orders/:id', status)
ws.onMessage('status', '/orders/:id', status)
cli.cli('orders/:id', status)
wf.step('orders/:id', { handler: () => console.log(status()) })`

const ANSWERS = [
    ['HTTP route', 'GET /orders/A-7', '{"id":"A-7","status":"shipped"}'],
    ['WebSocket message', '{"event":"status","path":"/orders/A-7","id":1}', '{"id":1,"data":{"id":"A-7","status":"shipped"}}'],
    ['CLI command', '$ my-app orders A-7', '{ "id": "A-7", "status": "shipped" }'],
    ['Workflow step', "wf.flow('check', ['orders/A-7'])", "{ id: 'A-7', status: 'shipped' }"],
]
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead
                title="Not only for HTTP."
                line="Write a function once and use it for an HTTP route, a WebSocket message (experimental), a CLI command or a workflow step."
                more="/wooks/"
                about="the kinds of events"
            />
            <div class="flow show">
                <div class="sheet night"><MarkedCode :code="CODE" /></div>
                <ul>
                    <li v-for="[name, call, answer] in ANSWERS" :key="name">
                        <b>{{ name }}</b
                        ><code>{{ call }}</code
                        ><code class="answer">→ {{ answer }}</code>
                    </li>
                </ul>
            </div>
        </div>
    </section>
</template>

<style scoped>
.flow {
    display: grid;
    gap: 20px;
}
.flow > * {
    min-width: 0;
}
ul {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
}
li {
    display: grid;
    gap: 3px;
    margin: 0;
    padding: 12px 18px;
    border-left: 6px solid #ff9e2d;
    border-radius: 10px;
    background: var(--vp-c-bg);
}
b {
    font-family: var(--font-display);
    font-size: 17px;
    font-weight: 760;
}
code {
    color: var(--vp-c-text-2);
    font-family: var(--vp-font-family-mono);
    font-size: 13px;
    line-height: 1.5;
    overflow-wrap: anywhere;
}
.answer {
    color: var(--accent);
    font-weight: 600;
}
@media (min-width: 640px) {
    ul {
        grid-template-columns: 1fr 1fr;
    }
}
@media (min-width: 1000px) {
    .flow {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
        gap: 24px;
    }
    .sheet {
        display: grid;
        align-content: center;
    }
    .sheet :deep(code) {
        line-height: 2;
    }
    ul {
        grid-template-columns: 1fr;
    }
}
</style>
