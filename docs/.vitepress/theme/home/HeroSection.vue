<script setup lang="ts">
import StartLinks from './StartLinks.vue'
</script>

<template>
    <section class="hero">
        <div class="paper" aria-hidden="true"></div>
        <div class="inner">
            <div class="text">
                <p class="name">Wooks</p>
                <h1>Composables for Node.js.</h1>
                <p class="line">
                    Small functions that read the request wherever you need it: useBody(), useCookies(),
                    useAuthorization(). No more passing req and res from function to function.
                </p>
                <StartLinks also="GitHub" href="https://github.com/wooksjs/wooksjs" />
            </div>
            <div class="emblem" aria-hidden="true">
                <i class="body">useBody()</i>
                <i class="cookies">useCookies()</i>
                <i class="logger">useLogger()</i>
                <i class="own">defineWook()</i>
                <!-- The chain of the logo. -->
                <svg viewBox="4 40 142 69">
                    <defs>
                        <linearGradient id="wooks-chain" x1="0" y1="1" x2="1" y2="0">
                            <stop offset="0" stop-color="#ff7d1a" />
                            <stop offset="0.42" stop-color="#ff9e2d" />
                            <stop offset="1" stop-color="#ffc04d" />
                        </linearGradient>
                    </defs>
                    <path
                        fill="url(#wooks-chain)"
                        fill-rule="evenodd"
                        clip-rule="evenodd"
                        d="M111 56H112.5C122.717 56 131 64.2827 131 74.5C131 84.7173 122.717 93 112.5 93H111C105.942 102.021 98.0887 107 88.0122 107H112.5C130.449 107 145 92.4493 145 74.5C145 56.5507 130.449 42 112.5 42H88.0122C98.0887 42 105.942 46.9792 111 56ZM88.0122 56L74 42H72.5C54.5507 42 40 56.5507 40 74.5C40 92.4493 54.5507 107 72.5 107H74L88.0122 93H72.5C62.2827 93 54 84.7173 54 74.5C54 64.2827 62.2827 56 72.5 56H88.0122Z"
                    />
                    <rect
                        x="12"
                        y="49"
                        width="91"
                        height="51"
                        rx="25.5"
                        fill="none"
                        stroke="url(#wooks-chain)"
                        stroke-width="14"
                    />
                </svg>
            </div>
        </div>
    </section>
</template>

<style scoped>
.landing .hero {
    margin-top: calc((var(--vp-nav-height) + var(--vp-layout-top-height, 0px)) * -1);
    padding-top: calc(var(--vp-nav-height) + var(--vp-layout-top-height, 0px) + 32px);
    padding-bottom: 52px;
    background: linear-gradient(var(--band), var(--vp-c-bg));
}
.paper {
    position: absolute;
    inset: 0;
    background-image: radial-gradient(var(--line) 1.6px, transparent 2px);
    background-size: 32px 32px;
    mask-image: linear-gradient(#000, transparent 85%);
    pointer-events: none;
}
.inner {
    position: relative;
    display: grid;
    justify-items: center;
    gap: 32px;
    text-align: center;
}
.name {
    margin: 0 0 14px;
    color: var(--vp-c-brand-1);
    font-family: var(--font-display);
    font-stretch: 112%;
    font-size: 22px;
    font-weight: 760;
    letter-spacing: -0.01em;
}
h1 {
    max-width: 10em;
    font-size: clamp(34px, 9.6vw, 52px);
    font-weight: 820;
    line-height: 1.05;
    letter-spacing: -0.03em;
}
.line {
    margin: 16px 0 0;
    color: var(--vp-c-text-2);
    font-size: 20px;
    line-height: 1.5;
    text-wrap: balance;
}
.start-links {
    justify-content: center;
    margin-top: 28px;
}
/* The way in. */
.start-links :deep(a:first-child) {
    background: #1d6289;
    color: #fff;
}
.start-links :deep(a:first-child:hover) {
    background: #174f6f;
}

/* The chain, and what hangs on it. */
.emblem {
    --width: 280px;

    position: relative;
    order: -1;
    width: var(--width);
    padding: calc(var(--width) * 0.14) 0;
}
.emblem::before {
    content: '';
    position: absolute;
    inset: -4% -10%;
    background:
        radial-gradient(closest-side at 32% 40%, rgba(61, 144, 190, 0.5), transparent),
        radial-gradient(closest-side at 70% 62%, rgba(255, 158, 45, 0.42), transparent);
    filter: blur(18px);
}
svg {
    position: relative;
    display: block;
    width: 90%;
    margin-inline: auto;
    filter: drop-shadow(0 18px 22px rgba(110, 52, 0, 0.3));
}
i {
    position: absolute;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 0.35em;
    height: 2.2em;
    padding: 0 0.85em;
    border-radius: 0.6em;
    background: #1d6289;
    box-shadow: 0 12px 22px -10px rgba(8, 40, 58, 0.75);
    color: #fff;
    font-family: var(--vp-font-family-mono);
    font-size: calc(var(--width) * 0.038);
    font-style: normal;
    font-weight: 700;
}
.body {
    top: 0;
    left: 6%;
}
.cookies {
    top: 5%;
    right: 0;
}
.logger {
    bottom: 3%;
    left: 0;
}
/* One of your own. */
.own {
    right: 4%;
    bottom: 0;
    background: #ffb65c;
    color: #0c2431;
}
@media (min-width: 560px) {
    .line span {
        display: block;
    }
}
@media (min-width: 860px) {
    .landing .hero {
        padding-top: calc(var(--vp-nav-height) + var(--vp-layout-top-height, 0px) + 60px);
        padding-bottom: 92px;
    }
    .inner {
        grid-template-columns: minmax(0, 1fr) auto;
        align-items: center;
        justify-items: start;
        text-align: left;
    }
    .start-links {
        justify-content: flex-start;
    }
    .emblem {
        --width: clamp(320px, 36vw, 500px);

        order: 0;
    }
}
</style>
