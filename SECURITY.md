# Security Policy

## Reporting a Vulnerability

We take the security of OvertCMS seriously. If you discover a vulnerability in a template from this repository (for example an XSS in a client template, a proxy misconfiguration in an admin template, or a leak in the compose stack), please report it **privately** rather than opening a public issue.

Vulnerabilities in OvertCMS Core itself belong to [OvertCMS/overt-cms-core](https://github.com/OvertCMS/overt-cms-core/security), but reports sent here are routed to the right maintainers.

### How to Report
- **Preferred:** Use GitHub's private **Security Advisories** ("Report a vulnerability" under the Security tab of this repository).
- **Email:** Send a report to **security@overtcms.com**.

Please include:
1. Affected template (`admins/<slug>` or `clients/<slug>`), commit SHA, and the OvertCMS Core version you tested with.
2. Clear reproduction steps or a minimal proof of concept.
3. Potential impact and any suggested remediation.

### Response Targets
- **Acknowledgment:** Within **48 hours** of receipt.
- **Triage & initial assessment:** Within **5 business days**.
- **Coordinated disclosure:** We will work with you to validate the issue, ship a fix, and credit you (if desired) once users have had a reasonable window to update.

## Supported Versions

Security fixes are applied to `main`. Templates are starting points: projects created with `npx degit` do not receive updates automatically, so watch this repository's security advisories and apply fixes to your copy.

## Safe Harbor

We will not pursue legal action against researchers who conduct good-faith security testing on their own deployments or submit reports in accordance with this policy, provided they do not access other users' data, disrupt production services, or publicly disclose unpatched vulnerabilities before coordinated remediation.
