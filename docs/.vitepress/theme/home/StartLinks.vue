<script setup lang="ts">
/** The way in, and one more link. */
defineProps<{ also: string; href: string }>()
</script>

<template>
    <div class="start-links">
        <a href="/wooks/quick-start">Get started</a>
        <a :href="href">{{ also }}</a>
    </div>
</template>

<style scoped>
.start-links {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
}
a {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 13px 26px;
    border-radius: 999px;
    background: #fff;
    box-shadow:
        0 0 0 2px #1d6289,
        0 12px 24px -14px rgba(8, 40, 58, 0.6);
    color: #0c2431;
    font-family: var(--font-display);
    font-stretch: 110%;
    font-size: 17px;
    font-weight: 740;
}
a:hover {
    background: #dff0f9;
}
</style>
