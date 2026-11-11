// Sample data for step 1. The servers are invented. The CVE numbers are public.
// Nothing here describes a real environment.

import type { Server } from "../core/match.ts";

export const SAMPLE_FILE_NAME = "advisory-sample.csv";

export const SAMPLE_ADVISORY_CSV = `cve,package,fixed_version,severity,title
CVE-2023-38545,curl,8.4.0,Critical,SOCKS5 heap buffer overflow
CVE-2023-38546,curl,8.4.0,Low,Cookie injection with none file
CVE-2022-3602,openssl,3.0.7,High,X.509 email address buffer overflow
CVE-2022-3786,openssl,3.0.7,High,X.509 email address variable length buffer overflow
CVE-2020-28500,lodash,4.17.21,Medium,Regular expression denial of service
CVE-2024-1086,kernel,5.15.149,High,Use-after-free in netfilter nf_tables
CVE-2021-44228,log4j-core,2.15.0,Critical,Remote code execution in JNDI lookup
`;

export const SAMPLE_SERVERS: Server[] = [
  { name: "lab-web-1", os: "Amazon Linux 2023", packages: [{ name: "openssl", version: "3.0.5" }, { name: "curl", version: "8.5.0" }] },
  { name: "lab-web-2", os: "Amazon Linux 2023", packages: [{ name: "openssl", version: "3.0.5" }, { name: "curl", version: "8.5.0" }] },
  { name: "lab-api-1", os: "Amazon Linux 2023", packages: [{ name: "openssl", version: "3.0.6" }] },
  { name: "lab-app-1", os: "Amazon Linux 2023", packages: [{ name: "lodash", version: "4.17.20", via: "npm" }, { name: "openssl", version: "3.0.8" }] },
  { name: "lab-app-2", os: "Amazon Linux 2023", packages: [{ name: "lodash", version: "4.17.20", via: "npm" }] },
  { name: "lab-job-1", os: "Amazon Linux 2023", packages: [{ name: "curl", version: "8.3.0" }] },
  { name: "lab-job-2", os: "Amazon Linux 2023", packages: [{ name: "curl", version: "8.3.0" }] },
  { name: "lab-db-1", os: "Amazon Linux 2023", packages: [{ name: "kernel", version: "5.15.148" }] },
];
