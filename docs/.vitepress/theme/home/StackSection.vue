<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

/** What the innermost function may ask for, and what is then read of the request. */
const CHOICES = [
    {
        id: 'cookie',
        name: 'A cookie',
        code: `
const { getCookie } = ‹own|useCookies()›
return { coupon: getCookie('coupon') }`,
        answer: '{"coupon":"SPRING"}',
    },
    {
        id: 'auth',
        name: 'The user',
        code: `
const { basicCredentials } = ‹own|useAuthorization()›
return { user: basicCredentials()?.username }`,
        answer: '{"user":"robin"}',
    },
    {
        id: 'body',
        name: 'The body',
        code: `
const { seats } = await ‹own|useBody()›.parseBody<Order>()
return { seats }`,
        answer: '{"seats":2}',
    },
    {
        id: 'none',
        name: 'Nothing',
        code: `
return { ok: true }`,
        answer: '{"ok":true}',
    },
]

const REQUEST = [
    ['cookie', 'Cookie', 'theme=dark; coupon=SPRING'],
    ['auth', 'Authorization', 'Basic ••••••••'],
    ['body', 'Body', '{"seats":2}'],
]
</script>

<template>
    <section class="band">
        <div class="inner">
            <SectionHead
                title="Stop passing req around."
                line="Any function, however deep in your code, can ask for the cookie, the user or the body. Wooks reads only what is asked for."
                more="/wooks/what"
                about="how Wooks works"
            />
            <div class="stage show">
                <fieldset>
                    <legend>Choose what priceOrder() needs:</legend>
                    <label v-for="choice in CHOICES" :key="choice.id">
                        <input
                            class="visually-hidden"
                            type="radio"
                            name="ask"
                            autocomplete="off"
                            :value="choice.id"
                            :checked="choice.id === 'cookie'"
                        />{{ choice.name }}
                    </label>
                </fieldset>
                <div class="calls night">
                    <p class="caption">Three functions, each calls the next. None of them passes req on.</p>
                    <p>app.post('/orders', () => placeOrder())</p>
                    <div>
                        <p>const placeOrder = () => priceOrder()</p>
                        <div>
                            <p>priceOrder()</p>
                            <MarkedCode
                                v-for="choice in CHOICES"
                                :key="choice.id"
                                :class="['of', choice.id]"
                                :code="choice.code"
                            />
                        </div>
                    </div>
                </div>
                <div class="request">
                    <p class="caption">The request, and what Wooks reads of it</p>
                    <p class="title">POST /orders</p>
                    <ul>
                        <li v-for="[id, name, value] in REQUEST" :key="id" :class="`part-${id}`">
                            <b>{{ name }}</b
                            ><code>{{ value }}</code
                            ><span class="read">read</span><span class="not">not read</span>
                        </li>
                    </ul>
                    <p v-for="choice in CHOICES" :key="choice.id" :class="['of', 'answer', choice.id]">
                        <span>Answer</span><b>201</b><code>{{ choice.answer }}</code>
                    </p>
                </div>
            </div>
        </div>
    </section>
</template>

<style scoped>
.stage {
    display: grid;
    gap: 20px;
}
.stage > * {
    min-width: 0;
}
fieldset {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin: 0;
    padding: 0;
    border: 0;
}
legend {
    margin-bottom: 12px;
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 720;
}
label {
    padding: 10px 24px;
    border: 2px solid #1d6289;
    border-radius: 99px;
    background: var(--vp-c-bg);
    font-family: var(--font-display);
    font-stretch: 108%;
    font-size: 17px;
    font-weight: 740;
    line-height: 1.4;
    cursor: pointer;
}
label:hover {
    background: color-mix(in srgb, #1d6289 14%, var(--vp-c-bg));
}
label:has(:checked) {
    background: #1d6289;
    color: #fff;
}
label:has(:focus-visible) {
    outline: 2px solid var(--vp-c-text-1);
    outline-offset: 2px;
}

/* One function in another. */
.calls {
    padding: 18px;
    border-radius: 18px;
    background: #0a2433;
}
.calls div {
    margin-top: 14px;
    padding: 16px;
    border-radius: 14px;
    background: #164a66;
}
.calls div div {
    background: #04161f;
    box-shadow: 0 0 0 3px #ff9e2d;
}
.calls p {
    margin: 0;
    font-family: var(--vp-font-family-mono);
    font-size: 14.5px;
    font-weight: 600;
    line-height: 1.5;
    overflow-wrap: anywhere;
}
.landing .caption {
    margin: 0 0 10px;
    color: var(--vp-c-text-2);
    font-family: var(--vp-font-family-base);
    font-size: 15.5px;
    font-weight: 400;
}
.landing .calls pre {
    min-height: 62px;
    padding: 12px 0 0;
}
.landing .calls :deep(pre code) {
    padding: 0;
}

.request {
    display: flex;
    flex-direction: column;
    padding: 18px;
    border-radius: 18px;
    background: var(--vp-c-bg);
}
.title {
    margin: 0;
    font-family: var(--vp-font-family-mono);
    font-size: 16px;
    font-weight: 700;
}
ul {
    display: grid;
    gap: 10px;
    margin: 14px 0;
    padding: 0;
    list-style: none;
}
li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 14px;
    margin: 0;
    padding: 9px 14px;
    border: 2px dashed var(--line);
    border-radius: 12px;
    font-size: 15px;
}
li b {
    min-width: 6.8em;
}
code {
    font-family: var(--vp-font-family-mono);
    font-size: 14px;
    overflow-wrap: anywhere;
}
li span {
    margin-left: auto;
    color: var(--vp-c-text-2);
    font-size: 14.5px;
    font-weight: 600;
}
.answer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin: auto 0 0;
    padding-top: 14px;
    border-top: 1px solid var(--line);
}
.answer span {
    font-weight: 650;
}
.answer b {
    padding: 1px 10px;
    border-radius: 6px;
    background: #0a7550;
    color: #fff;
    font-size: 14px;
}
.answer code {
    font-size: 16px;
    font-weight: 600;
}

/* The state of the radio buttons: it works without JavaScript. */
.stage:has([value='cookie']:checked) .of:not(.cookie),
.stage:has([value='auth']:checked) .of:not(.auth),
.stage:has([value='body']:checked) .of:not(.body),
.stage:has([value='none']:checked) .of:not(.none) {
    display: none;
}
.read {
    display: none;
}
.stage:has([value='cookie']:checked) .part-cookie,
.stage:has([value='auth']:checked) .part-auth,
.stage:has([value='body']:checked) .part-body {
    border: 2px solid #ff9e2d;
    background: color-mix(in srgb, #ff9e2d 16%, transparent);

    .read {
        display: block;
        color: var(--accent);
    }
    .not {
        display: none;
    }
}
@media (min-width: 1000px) {
    .stage {
        grid-template-columns: minmax(0, 7fr) minmax(0, 6fr);
        gap: 20px 24px;
    }
    fieldset {
        grid-column: 1 / 3;
    }
}
</style>
