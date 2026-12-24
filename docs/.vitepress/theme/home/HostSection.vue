<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
const app = express()
const wooks = ‹own|new WooksExpress(app)›

wooks.get('/hello/:name', () => \`Hello \${useRouteParams().get('name')}!\`)

app.get('/legacy', (req, res) => {
  res.send('handled by express')
})`

const ANSWERS = [
    ['GET /hello/Robin', 'Hello Robin!'],
    ['GET /legacy', 'handled by express'],
]
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                title="Fits the app you have."
                line="Add Wooks routes to Express, Fastify or h3, one at a time."
                more="/webapp/integrations/"
                about="the adapters for Express, Fastify and h3"
            />
            <div class="pair">
                <div class="sheet night"><MarkedCode :code="CODE" /></div>
                <dl>
                    <div v-for="[call, answer] in ANSWERS" :key="call">
                        <dt>{{ call }}</dt>
                        <dd>{{ answer }}</dd>
                    </div>
                </dl>
            </div>
        </div>
    </section>
</template>

<style scoped>
.pair {
    display: grid;
    gap: 16px;
}
dl {
    display: grid;
    gap: 16px;
    margin: 0;
}
dl div {
    padding: 14px 18px;
    border: 2px solid #ff9e2d;
    border-radius: 14px;
}
dl div:last-child {
    border-color: var(--line);
}
dt {
    color: var(--vp-c-text-2);
    font-family: var(--vp-font-family-mono);
    font-size: 13.5px;
}
dd {
    margin: 2px 0 0;
    font-size: 18px;
    font-weight: 700;
}
@media (min-width: 640px) {
    dl {
        grid-template-columns: 1fr 1fr;
    }
}
</style>
