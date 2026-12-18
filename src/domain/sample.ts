import {
  addEvent,
  day,
  emptyWorkspace,
  iso,
  newJob,
  type Listing,
  type Stage,
} from "./workspace.ts";

type Example = [
  string,
  string,
  string,
  Listing["mode"],
  Listing["type"],
  string,
  string,
  string,
  string,
  Stage?,
];
const examples: Example[] = [
  [
    "Cloudflare",
    "Cloud Security Intern",
    "Bengaluru, India",
    "Hybrid",
    "Internship",
    "INR 45,000 / month",
    "Join the infrastructure team to help keep the services behind our global network reliable. You will work with experienced engineers to build tools that make cloud environments safer for developers.",
    "Build Python tools that check cloud configurations.\nWork with the platform team to review access policies in AWS.\nDocument findings and share improvements with engineers.",
    "Familiarity with Linux, networking and Git. Experience with Terraform is a plus.",
  ],
  [
    "Stripe",
    "Software Engineer, New Grad",
    "Bengaluru, India",
    "On-site",
    "Graduate",
    "INR 18 - 24 LPA",
    "Build reliable financial products that help businesses accept payments. Work on a product team with support from a dedicated mentor.",
    "Design REST APIs and test changes.\nWork on developer tools in Python and SQL.\nParticipate in design discussions.",
    "Understanding of Git, algorithms and data structures. Distributed systems and Go are a plus.",
  ],
  [
    "Postman",
    "Platform Engineering Intern",
    "Remote, India",
    "Remote",
    "Internship",
    "INR 40,000 / month",
    "Work with the developer experience group on tools for maintaining services across engineering teams.",
    "Improve CI/CD workflows using GitHub Actions.\nCreate development environments with Docker.\nInvestigate slow builds.",
    "Python, Linux, Git and Kubernetes. Ansible preferred.",
  ],
  [
    "Razorpay",
    "DevOps Engineer Intern",
    "Bengaluru, India",
    "Hybrid",
    "Internship",
    "INR 38,000 / month",
    "Support the internal platform that powers merchant payments. Learn about production operations with a small engineering team.",
    "Improve deployment workflows.\nWrite scripts with Bash and Python.\nSupport releases on AWS.",
    "Git, Docker, Linux and Terraform.",
  ],
  [
    "Atlassian",
    "Graduate Software Engineer",
    "Remote, India",
    "Remote",
    "Graduate",
    "INR 19 LPA",
    "Work on collaboration products for teams around the world. Own small product features from discovery to delivery.",
    "Write TypeScript and React components.\nDevelop REST APIs and contribute to testing.",
    "Experience with Git and Java. Spring Boot is a bonus.",
  ],
  [
    "Notion",
    "Product Engineering Intern",
    "Hyderabad, India",
    "Hybrid",
    "Internship",
    "",
    "Improve the experience of creating and sharing knowledge across large teams.",
    "Implement React and TypeScript features.\nBuild integrations with PostgreSQL.\nDocument product decisions.",
    "Git and Node.js. Figma is a plus.",
  ],
  [
    "Datadog",
    "Cloud Engineering Intern",
    "Pune, India",
    "On-site",
    "Internship",
    "",
    "Bring observability tools to teams running large cloud platforms.",
    "Monitor deployments in AWS and Azure.\nTest Python scripts in Linux.",
    "Networking, Docker, Git, Kubernetes and Terraform.",
  ],
  [
    "GitLab",
    "Associate Software Engineer",
    "Remote",
    "Remote",
    "Graduate",
    "INR 14 - 18 LPA",
    "Help distributed teams ship their software. Open to candidates in India.",
    "Build developer automation and REST APIs.\nImprove CI/CD pipelines using Git.",
    "Knowledge of Go and Redis. Docker is a bonus.",
  ],
  [
    "Cisco",
    "Network Security Intern",
    "Chennai, India",
    "Hybrid",
    "Internship",
    "INR 32,000 / month",
    "Help the operations team maintain a reliable network for employees.",
    "Document networking services using Python.\nAssist with communication and reporting.",
    "Familiarity with Linux, TCP/IP, Splunk and Wireshark.",
  ],
  [
    "Figma",
    "Software Engineering Intern",
    "Remote",
    "Remote",
    "Internship",
    "",
    "Develop the foundations for creative tooling in a distributed product team.",
    "Build reusable design systems in React.\nImprove performance with TypeScript.",
    "Testing, HTML, CSS and JavaScript.",
  ],
  [
    "Zoho",
    "Automation Engineer Intern",
    "Chennai, India",
    "On-site",
    "Internship",
    "",
    "Improve product quality through repeatable engineering processes.",
    "Build Python utilities to support testing and automate deployment checks.",
    "SQL, Git, Java and Bash.",
  ],
  [
    "Shopify",
    "Backend Developer, Graduate",
    "Remote, India",
    "Remote",
    "Graduate",
    "",
    "Develop checkout services with an experienced team of engineers.",
    "Build integrations for merchants using REST APIs.\nCreate tests for new services.",
    "Git, PostgreSQL, Redis and GraphQL.",
  ],
  [
    "Sentry",
    "Developer Tools Intern",
    "Bengaluru, India",
    "Hybrid",
    "Internship",
    "INR 55,000 / month",
    "Help developers understand and resolve errors in their software.",
    "Create services using Python and build automated testing workflows.",
    "Git, Linux and React. Django preferred.",
    "Applied",
  ],
  [
    "Coinbase",
    "Cloud Platform Intern",
    "Remote, India",
    "Remote",
    "Internship",
    "",
    "Develop reliable infrastructure for consumer payments.",
    "Use AWS and Linux to improve the performance of backend services.",
    "Docker, Python and Terraform.",
    "Interview",
  ],
  [
    "Airbnb",
    "Software Engineer, Graduate",
    "Bengaluru, India",
    "Hybrid",
    "Graduate",
    "INR 22 LPA",
    "Work on tools that simplify hosting for new customers.",
    "Create accessible components with React and product designers.",
    "TypeScript, CSS, testing and SQL.",
    "Assessment",
  ],
];

export function sampleWorkspace() {
  const workspace = emptyWorkspace();
  workspace.sample = true;
  workspace.profileVersion = 1;
  workspace.profile = {
    ...workspace.profile,
    name: "Anika Rao",
    email: "anika@example.org",
    location: "Bengaluru, India",
    confirmed: true,
    source: "Fictional profile",
    cv: `EDUCATION
Bachelor of Technology in Computer Science | Example Institute | 2023-2027
Coursework: data structures, algorithms, networking, cloud security

EXPERIENCE
Platform Intern | Sample Labs | May 2026-Aug 2026
- Built Python automation to check AWS resource configurations and report changes.
- Maintained Linux build environments and improved collaboration across two teams.
- Created documentation for Git reviews and release testing.

PROJECTS
Campus workspace
- Built REST APIs with Python and PostgreSQL and a React dashboard in TypeScript.
- Added Docker packaging and a CI/CD workflow using GitHub Actions.

TECHNICAL SKILLS
Python, Git, AWS, Linux, Docker, SQL, TypeScript, React, HTML, CSS, Bash`,
  };
  workspace.jobs = examples.map(
    (
      [
        company,
        title,
        location,
        mode,
        type,
        salary,
        summary,
        tasks,
        required,
        stage,
      ],
      index,
    ) => {
      const published = iso(Date.now() - (index * 7 + 2) * 3600000);
      const job = newJob({
        id: `example-${index}`,
        company,
        title,
        location,
        mode,
        type,
        salary,
        published,
        added: published,
        url: "",
        source: "Sample",
        description: `${summary}\n\nResponsibilities\n${tasks}\n\nQualifications\n${required}`,
        deadline: iso(Date.now() + (12 + index) * day).slice(0, 10),
        questions: [
          {
            prompt: "Why are you interested in this role?",
            limit: 120,
            unit: "words",
            required: false,
            answer: "",
          },
        ],
      });
      if ([1, 4, 8].includes(index)) job.saved = true;
      if (stage) {
        job.stage = "Applied";
        addEvent(
          job,
          "stage",
          "Submitted on employer website",
          iso(Date.now() - (index + 1) * day),
        );
        if (stage !== "Applied") {
          job.stage = stage;
          addEvent(job, "stage", stage, iso(Date.now() - day));
        }
        if (stage === "Interview") job.interviewAt = iso(Date.now() + 2 * day);
      }
      return job;
    },
  );
  return workspace;
}
