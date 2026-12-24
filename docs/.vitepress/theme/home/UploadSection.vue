<script setup lang="ts">
import MarkedCode from './MarkedCode.vue'
import SectionHead from './SectionHead.vue'

const CODE = `
app.post('/documents', async () => {
  const upload = await ‹own|useBody().file({ maxSize: 50 * 1024 * 1024 })›
  const bytes = await upload.saveTo(join(UPLOADS, randomUUID()))

  return { bytes, name: upload.filename }
})`
</script>

<template>
    <section class="band">
        <div class="inner split">
            <SectionHead
                title="Large uploads, little memory."
                line="A file is written to disk while it arrives, never held whole in memory. One that is too large is refused, and nothing is left behind."
                more="/webapp/body#file-uploads"
                about="file uploads"
            />
            <div class="pair">
                <div class="sheet night">
                    <MarkedCode :code="CODE" />
                </div>
                <ul>
                    <li>
                        <p><b>report.pdf</b> 2 MB</p>
                        <p class="status"><i>201</i> Created</p>
                        <code>{"bytes":2097152,"name":"report.pdf"}</code>
                    </li>
                    <li class="refused">
                        <p><b>video.mp4</b> 60 MB</p>
                        <p class="status"><i>413</i> Payload Too Large</p>
                        <span>Over the limit of 50 MB. No file is left behind.</span>
                    </li>
                </ul>
            </div>
        </div>
    </section>
</template>

<style scoped>
.pair {
    display: grid;
    gap: 16px;
}
ul {
    display: grid;
    gap: 16px;
    margin: 0;
    padding: 0;
    list-style: none;
}
li {
    display: grid;
    gap: 8px;
    align-content: start;
    min-width: 0;
    margin: 0;
    padding: 16px 18px;
    border: 2px solid #0a7550;
    background: var(--vp-c-bg);
    border-radius: 14px;
    font-size: 15px;
}
.refused {
    border-color: #b04a00;
}
p {
    margin: 0;
    line-height: 1.4;
}
p b {
    font-size: 17px;
}
.status {
    font-weight: 650;
}
i {
    margin-right: 6px;
    padding: 1px 10px;
    border-radius: 6px;
    background: #0a7550;
    color: #fff;
    font-size: 14px;
    font-style: normal;
}
.refused i {
    background: #b04a00;
}
code {
    font-family: var(--vp-font-family-mono);
    font-size: 12.5px;
    overflow-wrap: anywhere;
}
span {
    color: var(--vp-c-text-2);
}
@media (min-width: 640px) {
    ul {
        grid-template-columns: 1fr 1fr;
    }
}
</style>
