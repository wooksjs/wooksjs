<script setup lang="ts">
import StartLinks from './StartLinks.vue'
</script>

<template>
    <section class="band end">
        <div class="inner">
            <div>
                <h2>Start with your first route.</h2>
                <code>npm install @wooksjs/event-http</code>
            </div>
            <StartLinks also="GitHub" href="https://github.com/wooksjs/wooksjs" />
        </div>
    </section>
</template>

<style scoped>
.landing .end {
    padding-block: 96px;
    background: #ff9e2d;
}
h2 {
    color: #0c2431;
}
code {
    display: block;
    margin-top: 12px;
    color: #0c2431;
    font-family: var(--vp-font-family-mono);
    font-size: 17px;
    font-weight: 600;
    overflow-wrap: anywhere;
}
.start-links :deep(a) {
    box-shadow: none;
}
.inner {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 28px 48px;
}
</style>
