<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
const useUser = ‹own|defineWook›((ctx) => {
  const id = useCookies(ctx).getCookie('session')
  console.log('looking up the user')

  const user = id && sessions.get(id)
  if (!user) throw new HttpError(401, 'Log in first')
  return user
})`

const CALLS = ['checkAccess()', 'priceOrder()', 'writeLog()']
</script>

<template>
    <section>
        <div class="inner split">
            <SectionHead
                title="Write your own composables."
                line="Wrap your own logic, such as finding the user, in defineWook(). It runs once per request, and every later call gets the same result."
                more="/wooks/custom-composables"
                about="composables of your own"
            />
            <div class="flow">
                <div class="sheet night"><MarkedCode :code="CODE" /></div>
                <p class="caption">Three functions need the user while one request is handled:</p>
                <div class="calls">
                    <p v-for="call in CALLS" :key="call">
                        <code>{{ call }}</code
                        ><span>calls <b>useUser()</b></span>
                    </p>
                </div>
                <p class="log"><span>Console:</span><code>looking up the user</code><b>printed once</b></p>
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
.caption {
    color: var(--vp-c-text-2);
    font-size: 15.5px;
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
.calls span {
    font-size: 14.5px;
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
    margin-left: auto;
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
