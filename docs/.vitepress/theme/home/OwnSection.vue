<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
const useUser = ‹own|defineWook›((ctx) => {
  const { basicCredentials } = useAuthorization(ctx)

  console.log('looking up the user')
  return { name: basicCredentials()?.username ?? 'guest' }
})`

const CALLS = ['checkAccess()', 'priceOrder()', 'writeLog()']
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                title="Write your own."
                line="It runs once per event, however often you call it."
                more="/webapp/more-hooks"
                about="composables of your own"
            />
            <div class="flow">
                <div class="sheet night"><MarkedCode :code="CODE" /></div>
                <div class="calls">
                    <p v-for="call in CALLS" :key="call">
                        <code>{{ call }}</code
                        ><b>useUser()</b>
                    </p>
                </div>
                <p class="log"><code>looking up the user</code><b>once</b></p>
            </div>
        </div>
    </section>
</template>

<style scoped>
.flow {
    display: grid;
    gap: 14px;
}
.calls {
    display: grid;
    gap: 14px;
}
p {
    margin: 0;
}
code {
    font-family: var(--vp-font-family-mono);
    font-size: 14px;
}
.calls p {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 12px 16px;
    border-radius: 12px;
    background: var(--vp-c-brand-soft);
}
.calls b {
    color: var(--vp-c-brand-1);
    font-family: var(--vp-font-family-mono);
    font-size: 14px;
}
.log {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 12px;
    padding: 12px 16px;
    border: 3px solid #ff9e2d;
    border-radius: 12px;
}
.log b {
    color: var(--accent);
    font-family: var(--font-display);
    font-size: 19px;
    font-weight: 780;
}
@media (min-width: 640px) {
    .calls {
        grid-template-columns: repeat(3, 1fr);
    }
    .calls p {
        flex-direction: column;
    }
}
</style>
