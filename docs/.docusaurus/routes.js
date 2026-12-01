import React from 'react';
import ComponentCreator from '@docusaurus/ComponentCreator';

export default [
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug', 'c4f'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug/config',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug/config', '7e2'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug/content',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug/content', '63c'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug/globalData',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug/globalData', 'b4b'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug/metadata',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug/metadata', 'f73'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug/registry',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug/registry', 'dcd'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/__docusaurus/debug/routes',
    component: ComponentCreator('/uptime-monitor-infrastructure/__docusaurus/debug/routes', '041'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/markdown-page',
    component: ComponentCreator('/uptime-monitor-infrastructure/markdown-page', '290'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/',
    component: ComponentCreator('/uptime-monitor-infrastructure/', '4a0'),
    exact: true
  },
  {
    path: '/uptime-monitor-infrastructure/',
    component: ComponentCreator('/uptime-monitor-infrastructure/', '998'),
    routes: [
      {
        path: '/uptime-monitor-infrastructure/',
        component: ComponentCreator('/uptime-monitor-infrastructure/', '080'),
        routes: [
          {
            path: '/uptime-monitor-infrastructure/',
            component: ComponentCreator('/uptime-monitor-infrastructure/', 'fd1'),
            routes: [
              {
                path: '/uptime-monitor-infrastructure/adr/ADR-001-monorepo-structure',
                component: ComponentCreator('/uptime-monitor-infrastructure/adr/ADR-001-monorepo-structure', '635'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/adr/ADR-002-tech-stack-selection',
                component: ComponentCreator('/uptime-monitor-infrastructure/adr/ADR-002-tech-stack-selection', '006'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/adr/ADR-003-mongodb-over-sql',
                component: ComponentCreator('/uptime-monitor-infrastructure/adr/ADR-003-mongodb-over-sql', '67f'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/adr/ADR-004-docker-for-local-db',
                component: ComponentCreator('/uptime-monitor-infrastructure/adr/ADR-004-docker-for-local-db', 'ba4'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/adr/overview',
                component: ComponentCreator('/uptime-monitor-infrastructure/adr/overview', 'ac8'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/api-reference/authentication',
                component: ComponentCreator('/uptime-monitor-infrastructure/api-reference/authentication', '3ea'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/api-reference/endpoints/health-checks',
                component: ComponentCreator('/uptime-monitor-infrastructure/api-reference/endpoints/health-checks', '9d1'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/api-reference/endpoints/monitors',
                component: ComponentCreator('/uptime-monitor-infrastructure/api-reference/endpoints/monitors', '675'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/api-reference/endpoints/status',
                component: ComponentCreator('/uptime-monitor-infrastructure/api-reference/endpoints/status', '0a1'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/api-reference/error-codes',
                component: ComponentCreator('/uptime-monitor-infrastructure/api-reference/error-codes', 'e50'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/api-reference/overview',
                component: ComponentCreator('/uptime-monitor-infrastructure/api-reference/overview', '70f'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/backend-architecture',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/backend-architecture', '6ac'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/component-diagram',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/component-diagram', 'd11'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/data-flow-diagram',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/data-flow-diagram', '65c'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/database-design',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/database-design', '3f9'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/frontend-architecture',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/frontend-architecture', 'e0f'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/infrastructure',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/infrastructure', '831'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/architecture/system-overview',
                component: ComponentCreator('/uptime-monitor-infrastructure/architecture/system-overview', '6e8'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/backend/controllers',
                component: ComponentCreator('/uptime-monitor-infrastructure/backend/controllers', '9dc'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/backend/models',
                component: ComponentCreator('/uptime-monitor-infrastructure/backend/models', 'd0d'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/backend/routes',
                component: ComponentCreator('/uptime-monitor-infrastructure/backend/routes', '21a'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/backend/server-setup',
                component: ComponentCreator('/uptime-monitor-infrastructure/backend/server-setup', 'd38'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/backend/services',
                component: ComponentCreator('/uptime-monitor-infrastructure/backend/services', '77b'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/backend/utils',
                component: ComponentCreator('/uptime-monitor-infrastructure/backend/utils', 'bcc'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/changelog',
                component: ComponentCreator('/uptime-monitor-infrastructure/changelog', '578'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/database/data-seeding',
                component: ComponentCreator('/uptime-monitor-infrastructure/database/data-seeding', 'bb4'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/database/indexing-strategy',
                component: ComponentCreator('/uptime-monitor-infrastructure/database/indexing-strategy', '9db'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/database/migrations',
                component: ComponentCreator('/uptime-monitor-infrastructure/database/migrations', 'd1b'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/database/schema-design',
                component: ComponentCreator('/uptime-monitor-infrastructure/database/schema-design', '9b1'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/developer-guide/code-review-checklist',
                component: ComponentCreator('/uptime-monitor-infrastructure/developer-guide/code-review-checklist', '08f'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/developer-guide/coding-standards',
                component: ComponentCreator('/uptime-monitor-infrastructure/developer-guide/coding-standards', '91d'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/developer-guide/contributing',
                component: ComponentCreator('/uptime-monitor-infrastructure/developer-guide/contributing', 'e50'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/developer-guide/debugging-guide',
                component: ComponentCreator('/uptime-monitor-infrastructure/developer-guide/debugging-guide', 'e7c'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/developer-guide/git-workflow',
                component: ComponentCreator('/uptime-monitor-infrastructure/developer-guide/git-workflow', '699'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/devops/ci-cd-pipeline',
                component: ComponentCreator('/uptime-monitor-infrastructure/devops/ci-cd-pipeline', '32c'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/devops/deployment',
                component: ComponentCreator('/uptime-monitor-infrastructure/devops/deployment', '05c'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/devops/docker',
                component: ComponentCreator('/uptime-monitor-infrastructure/devops/docker', 'ccf'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/devops/environment-variables',
                component: ComponentCreator('/uptime-monitor-infrastructure/devops/environment-variables', '0db'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/devops/local-setup',
                component: ComponentCreator('/uptime-monitor-infrastructure/devops/local-setup', 'd9a'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/frontend/component-library',
                component: ComponentCreator('/uptime-monitor-infrastructure/frontend/component-library', 'd2c'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/frontend/routing',
                component: ComponentCreator('/uptime-monitor-infrastructure/frontend/routing', 'be3'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/frontend/services',
                component: ComponentCreator('/uptime-monitor-infrastructure/frontend/services', '519'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/frontend/state-management',
                component: ComponentCreator('/uptime-monitor-infrastructure/frontend/state-management', '083'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/frontend/styling-guide',
                component: ComponentCreator('/uptime-monitor-infrastructure/frontend/styling-guide', '9f1'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/operations/backup-and-recovery',
                component: ComponentCreator('/uptime-monitor-infrastructure/operations/backup-and-recovery', '5cc'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/operations/incident-response',
                component: ComponentCreator('/uptime-monitor-infrastructure/operations/incident-response', '080'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/operations/logging',
                component: ComponentCreator('/uptime-monitor-infrastructure/operations/logging', '766'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/operations/monitoring-and-alerts',
                component: ComponentCreator('/uptime-monitor-infrastructure/operations/monitoring-and-alerts', '948'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/project-overview/project-charter',
                component: ComponentCreator('/uptime-monitor-infrastructure/project-overview/project-charter', '7fa'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/project-overview/project-timeline',
                component: ComponentCreator('/uptime-monitor-infrastructure/project-overview/project-timeline', '85a'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/project-overview/tech-stack',
                component: ComponentCreator('/uptime-monitor-infrastructure/project-overview/tech-stack', '882'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/project-overview/vision-and-goals',
                component: ComponentCreator('/uptime-monitor-infrastructure/project-overview/vision-and-goals', 'b63'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/security/authentication',
                component: ComponentCreator('/uptime-monitor-infrastructure/security/authentication', '05e'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/security/data-protection',
                component: ComponentCreator('/uptime-monitor-infrastructure/security/data-protection', '3fb'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/security/dependency-audit',
                component: ComponentCreator('/uptime-monitor-infrastructure/security/dependency-audit', 'f2b'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/security/security-overview',
                component: ComponentCreator('/uptime-monitor-infrastructure/security/security-overview', 'f53'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/testing/e2e-tests',
                component: ComponentCreator('/uptime-monitor-infrastructure/testing/e2e-tests', 'b5c'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/testing/integration-tests',
                component: ComponentCreator('/uptime-monitor-infrastructure/testing/integration-tests', '695'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/testing/test-coverage-report',
                component: ComponentCreator('/uptime-monitor-infrastructure/testing/test-coverage-report', '769'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/testing/testing-strategy',
                component: ComponentCreator('/uptime-monitor-infrastructure/testing/testing-strategy', 'a71'),
                exact: true,
                sidebar: "mainSidebar"
              },
              {
                path: '/uptime-monitor-infrastructure/testing/unit-tests',
                component: ComponentCreator('/uptime-monitor-infrastructure/testing/unit-tests', 'd0d'),
                exact: true,
                sidebar: "mainSidebar"
              }
            ]
          }
        ]
      }
    ]
  },
  {
    path: '*',
    component: ComponentCreator('*'),
  },
];
