import { defineConfig, DefaultTheme } from 'vitepress'
import { llmstxtPlugin } from 'vitepress-plugin-llmstxt'

import { sidebar } from './sidebar'

const ogDescription = 'Composables for Node.js — No req/res. No middleware. Just functions.'
const ogImage = 'https://wooks.moost.org/og-wooks.png'
const ogTitle = 'Wooks Official Documentation'
const twitterImage = 'https://wooks.moost.org/wooksjs-small.png'

// netlify envs
// const deployURL = process.env.DEPLOY_PRIME_URL || ''
// const commitRef = process.env.COMMIT_REF?.slice(0, 8) || 'dev'

export default defineConfig({
    cleanUrls: true,
    sitemap: { hostname: 'https://wooks.moost.org' },
    // One address per page for search engines: the same as in the sitemap.
    transformHead: ({ pageData }) => {
        if (pageData.isNotFound) return []
        const path = pageData.relativePath.replace(/(^|\/)index\.md$/, '$1').replace(/\.md$/, '')
        const url = `https://wooks.moost.org/${path}`
        return [
            ['link', { rel: 'canonical', href: url }],
            ['meta', { property: 'og:url', content: url }],
            ['meta', { property: 'og:title', content: pageData.title || ogTitle }],
            ['meta', { property: 'og:description', content: pageData.description || ogDescription }],
        ]
    },

    lang: 'en-US',
    title: ' ',
    description: 'Composables for Node.js',

    ignoreDeadLinks: 'localhostLinks',

    titleTemplate: ':title | Wooks',

    head: [
        ['link', { rel: 'icon', type: 'image/svg+xml', href: '/logo.svg' }],
        ['meta', { property: 'og:type', content: 'website' }],
        ['meta', { property: 'og:image', content: ogImage }],
        ['meta', { name: 'twitter:card', content: 'summary' }],
        ['meta', { name: 'twitter:site', content: '@MAVrik7' }],
        ['meta', { name: 'twitter:image', content: twitterImage }],
        ['meta', { name: 'theme-color', content: '#3D90BE' }],
        ['script', { async: '', src: 'https://scripts.simpleanalyticscdn.com/latest.js' }],
    ],

    vite: {
        plugins: [llmstxtPlugin({
            hostname: 'wooks.moost.org',
        })],
    },

    themeConfig: {
        logo: '/wooks-full-logo.svg', //'/logo.svg',

        search: {
            provider: 'local'
        },

        editLink: {
            pattern: 'https://github.com/wooksjs/wooksjs/edit/main/docs/:path',
            text: 'Suggest changes to this page',
        },

        socialLinks: [
            // { icon: 'twitter', link: 'https://twitter.com/wooksjs' },
            //   { icon: 'discord', link: 'https://chat.wooksjs.dev' },
            { icon: 'github', link: 'https://github.com/wooksjs/wooksjs' },
        ],

        footer: {
            message: `Released under the MIT License.`,
            copyright: 'Copyright © 2023-present Artem Maltsev',
        },

        nav: [
            { text: 'About Wooks', link: '/wooks/what', activeMatch: '/wooks/' },
            {
                text: 'Adapters',
                items: [
                    { text: 'Web App', link: '/webapp/' },
                    { text: 'WebSocket', link: '/wsapp/' },
                    { text: 'CLI App', link: '/cliapp/' },
                    { text: 'Workflows', link: '/wf/' },
                    { text: 'AI Tools (MCP)', link: '/mcp/' },
                ],
            },
            {
                text: 'Benchmarks',
                activeMatch: '/benchmarks/',
                items: [
                    { text: 'Router', link: '/benchmarks/router' },
                    { text: 'Wooks HTTP', link: '/benchmarks/wooks-http' },
                ],
            },
            {
                text: 'Ecosystem',
                items: [
                    { text: 'Moost', link: 'https://moost.org' },
                    { text: 'Aooth (Auth + RBAC)', link: 'https://aooth.moost.org' },
                    { text: 'Atscript', link: 'https://atscript.dev' },
                    { text: 'Atscript DB', link: 'https://db.atscript.dev' },
                    { text: 'Atscript UI', link: 'https://ui.atscript.dev' },
                    { text: 'Atscript Java', link: 'https://java.atscript.dev' },
                    { text: 'Atscript OData', link: 'https://odata.atscript.dev' },
                ],
            },
            {
                text: 'Resources',
                items: [
                    { text: 'AI Skill', link: '/ai-skill' },
                    { text: 'Team', link: '/team' },
                    {
                        items: [
                            {
                                text: 'Changelog',
                                link: 'https://github.com/wooksjs/wooksjs/blob/main/CHANGELOG.md',
                            },
                        ],
                    },
                ],
            },
        ],

        sidebar,
    },
})
