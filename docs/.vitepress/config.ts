import { defineConfig, DefaultTheme } from 'vitepress'
import { llmstxtPlugin } from 'vitepress-plugin-llmstxt'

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

        sidebar: {
            '/benchmarks/': [
                {
                    text: 'Benchmarks',
                    items: [
                        {
                            text: 'Router',
                            link: '/benchmarks/router',
                        },
                        {
                            text: 'Wooks HTTP',
                            link: '/benchmarks/wooks-http',
                        },
                    ],
                },
            ],
            '/wooks/': [
                {
                    text: 'Wooks',
                    items: [
                        {
                            text: 'What is Wooks',
                            link: '/wooks/what',
                        },
                        {
                            text: 'Why Wooks',
                            link: '/wooks/why',
                        },
                        {
                            text: 'Wooks Flavors',
                            link: '/wooks/',
                        },
                        {
                            text: 'Generic Wooks',
                            link: '/wooks/generic-wooks',
                        },
                        {
                            text: 'Type Safety',
                            link: '/wooks/type-safety',
                        },
                        {
                            text: 'Advanced',
                            // collapsible: true,
                            collapsed: false,
                            items: [
                                {
                                    text: 'Wooks Context',
                                    link: '/wooks/advanced/wooks-context',
                                },
                                {
                                    text: 'Custom Event Context',
                                    link: '/wooks/advanced/custom-context',
                                },
                                {
                                    text: 'Custom Wooks Adapter',
                                    link: '/wooks/advanced/wooks-adapter',
                                },
                                {
                                    text: 'Logging in Wooks',
                                    link: '/wooks/advanced/logging',
                                },
                            ],
                        }      
                    ],
                },
            ],
            '/webapp/': [
                {
                    text: 'Web Application',
                    items: [
                        {
                            text: 'Introduction',
                            link: '/webapp/introduction',
                        },
                        {
                            text: 'Comparison',
                            link: '/webapp/comparison',
                        },
                        {
                            text: 'Quick Start',
                            link: '/webapp/',
                        },
                        {
                            text: 'Routing',
                            link: '/webapp/routing',
                        },
                        {
                            text: 'Composables',
                            collapsed: false,
                            link: '/webapp/composables/',
                            items: [
                                {
                                    text: 'Request',
                                    link: '/webapp/composables/request',
                                },
                                {
                                    text: 'Behind a Proxy',
                                    link: '/webapp/proxy-trust',
                                },
                                {
                                    text: 'Locale',
                                    link: '/webapp/locale',
                                },
                                {
                                    text: 'Response',
                                    link: '/webapp/composables/response',
                                },
                                {
                                    text: 'Compression',
                                    link: '/webapp/compression',
                                },
                                {
                                    text: 'Body Parser',
                                    link: '/webapp/body',
                                },
                                {
                                    text: 'Proxy Requests',
                                    link: '/webapp/proxy',
                                },
                                {
                                    text: 'Serve Static',
                                    link: '/webapp/static',
                                },
                            ],
                        },
                        {
                            text: 'Programmatic Fetch',
                            link: '/webapp/fetch',
                        },
                        {
                            text: 'Testing',
                            link: '/webapp/testing',
                        },
                        {
                            text: 'Advanced',
                            collapsed: true,
                            items: [
                                {
                                    text: 'Custom Composables',
                                    link: '/webapp/more-hooks',
                                },
                            ],
                        },
                        {
                            text: 'Framework Integrations',
                            collapsed: true,
                            link: '/webapp/integrations/',
                            items: [
                                {
                                    text: 'Express',
                                    link: '/webapp/express',
                                },
                                {
                                    text: 'Fastify',
                                    link: '/webapp/fastify',
                                },
                                {
                                    text: 'H3',
                                    link: '/webapp/h3',
                                },
                            ],
                        },
                        {
                            text: 'Logging in Wooks',
                            link: '/webapp/logging',
                        },
                    ]
                }],
            '/wsapp/': [
                {
                    text: 'WebSocket',
                    items: [
                        {
                            text: 'Introduction',
                            link: '/wsapp/introduction',
                        },
                        {
                            text: 'Quick Start',
                            link: '/wsapp/',
                        },
                        {
                            text: 'Server',
                            collapsed: false,
                            items: [
                                {
                                    text: 'Composables',
                                    link: '/wsapp/composables',
                                },
                                {
                                    text: 'Rooms & Broadcasting',
                                    link: '/wsapp/rooms',
                                },
                            ],
                        },
                        {
                            text: 'Client',
                            link: '/wsapp/client',
                        },
                        {
                            text: 'Wire Protocol',
                            link: '/wsapp/protocol',
                        },
                        {
                            text: 'Advanced',
                            collapsed: true,
                            items: [
                                {
                                    text: 'Testing',
                                    link: '/wsapp/testing',
                                },
                            ],
                        },
                        {
                            text: 'Logging in Wooks',
                            link: '/wsapp/logging',
                        },
                    ]
                }],
            '/cliapp/': [
                {
                    text: 'CLI Application',
                    items: [
                        {
                            text: 'Introduction',
                            link: '/cliapp/introduction',
                        },
                        {
                            text: 'Quick Start',
                            link: '/cliapp/',
                        },
                        {
                            text: 'Routing',
                            link: '/cliapp/routing',
                        },
                        {
                            text: 'Command Options',
                            link: '/cliapp/options',
                        },
                        {
                            text: 'Command Usage (Help)',
                            link: '/cliapp/cli-help',
                        },
                        {
                            text: 'Logging in Wooks',
                            link: '/cliapp/logging',
                        },
                    ]
                }],
            '/wf/': [
                {
                    text: 'Workflows',
                    items: [
                        {
                            text: 'Introduction',
                            link: '/wf/introduction',
                        },
                        {
                            text: 'Why Workflows',
                            link: '/wf/why',
                        },
                        {
                            text: 'Quick Start',
                            link: '/wf/',
                        },
                        {
                            text: 'Building Workflows',
                            collapsed: false,
                            items: [
                                {
                                    text: 'Steps',
                                    link: '/wf/steps',
                                },
                                {
                                    text: 'Flows',
                                    link: '/wf/flows',
                                },
                            ],
                        },
                        {
                            text: 'Execution',
                            collapsed: false,
                            items: [
                                {
                                    text: 'Input & Resume',
                                    link: '/wf/input-and-resume',
                                },
                                {
                                    text: 'Composables',
                                    link: '/wf/composables',
                                },
                            ],
                        },
                        {
                            text: 'Integration',
                            collapsed: false,
                            items: [
                                {
                                    text: 'HTTP Integration',
                                    link: '/wf/http-integration',
                                },
                                {
                                    text: 'Outlets',
                                    link: '/wf/outlets',
                                },
                            ],
                        },
                    ]
                }],
        },
    },
})
