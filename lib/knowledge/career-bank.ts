export type InterviewQuestionEntry = {
  round: "Technical" | "Scenario" | "HR / Behavioral";
  question: string;
  whatStrongAnswersInclude: string;
};

export type RoleGuideEntry = {
  id: string;
  title: string;
  aliases: string[];
  category: "tech" | "data" | "design" | "commerce" | "business" | "core" | "operations";
  summary: string;
  entryPaths: string[];
  mustHaveSkills: string[];
  goodToHaveSkills: string[];
  typicalHiringRounds: {
    serviceAndItCompanies: string;
    productAndSaasCompanies: string;
    startupsAndMidsize: string;
  };
  interviewQuestions: InterviewQuestionEntry[];
};

export const ROLE_AND_INTERVIEW_BANK: RoleGuideEntry[] = [
  {
    id: "backend-developer",
    title: "Backend Software Developer",
    aliases: ["backend", "python developer", "java developer", "node developer", "software engineer", "sde", "api developer"],
    category: "tech",
    summary: "Builds server-side APIs, databases, authentication, and business logic powering web and mobile apps.",
    entryPaths: ["B.E./B.Tech CSE/IT, BCA, MCA, B.Sc CS, or self-taught portfolio with 2-3 deployed API projects"],
    mustHaveSkills: ["One primary language (Python, Java, JavaScript/TypeScript, or Go)", "SQL & relational databases (PostgreSQL/MySQL)", "REST APIs & HTTP fundamentals", "Git & debugging"],
    goodToHaveSkills: ["Docker", "Redis/Caching", "Unit & integration testing", "Linux CLI & basic cloud deployment"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Online Aptitude + Coding basics (1-2 easy/medium problems) 2) Technical interview on language basics, OOPs, SQL queries, and projects 3) HR discussion.",
      productAndSaasCompanies: "1) Online coding / DSA or practical problem test 2) 1-2 Technical rounds (DSA + API/database design + project deep-dive) 3) Hiring Manager / Behavioral round.",
      startupsAndMidsize: "1) Short take-home assignment or live API/bug-fix task 2) Practical discussion on trade-offs, database schema, and GitHub code 3) Founder/Culture chat.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "Explain the difference between SQL INNER JOIN and LEFT JOIN with a real example from a database you worked with.",
        whatStrongAnswersInclude: "Clear definition of matched vs unmatched rows, concrete 2-table example (e.g. users and orders), and handling NULL values.",
      },
      {
        round: "Technical",
        question: "What happens step-by-step when a client sends a POST request with invalid JSON or an expired token to your API?",
        whatStrongAnswersInclude: "Validation before DB writes, exact HTTP status codes (400 vs 401 vs 403), safe error messages without leaking stack traces.",
      },
      {
        round: "Scenario",
        question: "An endpoint returning user profiles suddenly slows down from 120ms to 4 seconds. How would you diagnose and fix it?",
        whatStrongAnswersInclude: "Measure/profile DB query vs network, check missing indexes or N+1 queries, add pagination or caching.",
      },
      {
        round: "HR / Behavioral",
        question: "Tell me about a tough bug you encountered in a project and how you tracked it down.",
        whatStrongAnswersInclude: "Situation -> hypothesis -> exact debugging steps -> fix verified + what you learned.",
      },
    ],
  },
  {
    id: "frontend-fullstack",
    title: "Frontend / Full-Stack Web Developer",
    aliases: ["frontend", "full stack", "fullstack", "react", "next.js", "web developer", "ui developer", "javascript"],
    category: "tech",
    summary: "Creates responsive, accessible user interfaces in the browser and connects them cleanly to backend APIs.",
    entryPaths: ["Any degree or diploma with live deployed web apps demonstrating responsive UI, state management, and API integration"],
    mustHaveSkills: ["HTML5 & semantic markup", "CSS / Tailwind CSS & responsive layouts", "JavaScript (ES6+) & TypeScript", "React or Next.js", "REST API integration & browser DevTools"],
    goodToHaveSkills: ["Accessibility (ARIA, keyboard navigation)", "Form validation (Zod)", "Testing (Vitest/Playwright)", "Core Web Vitals performance"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude + HTML/CSS/JS MCQs 2) Project walkthrough + DOM/React lifecycle questions 3) HR round.",
      productAndSaasCompanies: "1) Machine coding / UI component round (build interactive list/filter/form) 2) JS fundamentals (closures, async, event loop) & React state architecture 3) Behavioral.",
      startupsAndMidsize: "1) Take-home UI feature or live pair-programming on React/Next.js 2) Code review + responsiveness/edge-case discussion 3) Founder chat.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "Why should you avoid calling setState directly during render, and when do you need useEffect vs derived state?",
        whatStrongAnswersInclude: "Preventing infinite render loops, computing derived values directly during render instead of extra effects.",
      },
      {
        round: "Technical",
        question: "How do you prevent double form submissions and race conditions when a user clicks Submit twice quickly?",
        whatStrongAnswersInclude: "Disable button via loading state, synchronous ref lock, AbortController or idempotency check.",
      },
      {
        round: "Scenario",
        question: "Your mobile users say the chat input is hidden or causes sideways scrolling at 375px width. How do you fix it?",
        whatStrongAnswersInclude: "Flex min-w-0, dvh/mobile viewport sizing, testing at 375px in DevTools, checking fixed-width elements.",
      },
      {
        round: "HR / Behavioral",
        question: "Walk me through the hardest UI component you built from scratch.",
        whatStrongAnswersInclude: "Concrete user problem, state choices, accessibility/keyboard handling, and trade-offs.",
      },
    ],
  },
  {
    id: "data-analyst",
    title: "Data Analyst / Business Intelligence Analyst",
    aliases: ["data analyst", "bi analyst", "power bi", "tableau", "sql analyst", "analytics", "reporting analyst"],
    category: "data",
    summary: "Cleans raw business data, writes SQL/spreadsheet queries, builds dashboards, and turns numbers into clear decisions.",
    entryPaths: ["B.Sc, B.Com, BBA, B.E./B.Tech, Economics, or Statistics with 2-3 business dashboard + SQL case-study projects"],
    mustHaveSkills: ["SQL (joins, GROUP BY, CTEs, window functions)", "Microsoft Excel / Google Sheets (Pivot tables, XLOOKUP)", "One BI tool (Power BI or Tableau)", "Data cleaning & storytelling"],
    goodToHaveSkills: ["Python (pandas)", "Basic A/B testing & statistics", "Business domain KPIs (retention, conversion, churn)"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude & data interpretation test 2) SQL queries + Excel scenario questions + project walkthrough 3) HR.",
      productAndSaasCompanies: "1) SQL live coding + take-home dataset analysis 2) Business case study ('Why did weekly orders drop 15%?') 3) Stakeholder communication round.",
      startupsAndMidsize: "1) Practical SQL + messy CSV take-home dashboard 2) Discussion of KPI definitions and insights 3) Manager fit.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "How would you find the top 3 highest-spending customers per city using SQL?",
        whatStrongAnswersInclude: "Using CTE + DENSE_RANK() or ROW_NUMBER() OVER (PARTITION BY city ORDER BY total_spend DESC) filtered <= 3.",
      },
      {
        round: "Scenario",
        question: "A stakeholder says sales numbers on your Power BI dashboard don't match their Excel sheet. What do you check first?",
        whatStrongAnswersInclude: "Date filters, timezones, NULL/duplicate rows, inner vs left join drops, refresh timestamps.",
      },
      {
        round: "Technical",
        question: "When would you report median instead of average (mean) for customer order value or delivery time?",
        whatStrongAnswersInclude: "Skewed distributions and outliers pulling the mean upward, giving a distorted view of typical experience.",
      },
      {
        round: "HR / Behavioral",
        question: "Tell me about an insight you uncovered in a dataset that surprised you.",
        whatStrongAnswersInclude: "Exact dataset, question explored, data issue or finding, and how you presented it simply.",
      },
    ],
  },
  {
    id: "data-science-ml",
    title: "Data Scientist / ML Engineer",
    aliases: ["data scientist", "machine learning", "ml engineer", "ai engineer", "nlp", "llm"],
    category: "data",
    summary: "Builds, evaluates, and deploys predictive models, NLP/LLM workflows, and statistical experiments.",
    entryPaths: ["STEM/CS/Stats graduates or skilled builders with end-to-end evaluated ML/LLM projects (not just Kaggle notebooks)"],
    mustHaveSkills: ["Python (NumPy, pandas, scikit-learn)", "SQL", "Probability, statistics & evaluation metrics (precision/recall/ROC-AUC/RMSE)", "Train/validation/test split & avoiding data leakage"],
    goodToHaveSkills: ["PyTorch / Transformers", "LLM prompting, structured output & evals", "FastAPI / model serving", "Docker"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude + Python/SQL coding 2) ML basics (overfitting, bias-variance, regression/classification) 3) Project defense.",
      productAndSaasCompanies: "1) Python + SQL coding 2) ML theory & case design (fraud, churn, recommendation, RAG evals) 3) System/deployment discussion.",
      startupsAndMidsize: "1) End-to-end ML/LLM take-home prototype with evaluation metrics 2) Architecture & failure-mode discussion.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "If only 2% of transactions are fraud, why is 98% model accuracy misleading and which metric should you track?",
        whatStrongAnswersInclude: "Class imbalance; Precision, Recall, F1, PR-AUC, and business cost of false negatives vs false positives.",
      },
      {
        round: "Technical",
        question: "What is data leakage and how can scaling features before train/test split cause it?",
        whatStrongAnswersInclude: "Test distribution leaking into training stats; fit scalers/imputers strictly on training fold via Pipeline.",
      },
      {
        round: "Scenario",
        question: "How would you evaluate an AI chatbot to verify it stops inventing facts from uploaded PDFs?",
        whatStrongAnswersInclude: "Automated fixture evals, schema validation, faithfulness checks against source chunks, adversarial injection tests.",
      },
    ],
  },
  {
    id: "qa-testing",
    title: "QA / Software Test Engineer",
    aliases: ["qa", "tester", "software testing", "sdet", "automation testing", "quality assurance", "selenium", "playwright"],
    category: "tech",
    summary: "Ensures software reliability by designing test plans, catching edge-case bugs early, and automating regression suites.",
    entryPaths: ["Any CS/IT/Engineering/Science graduate with strong bug-reporting skills, SQL basics, and 1-2 automated UI/API test projects"],
    mustHaveSkills: ["Test case design (boundary values, negative cases)", "Clear bug reporting (steps, expected vs actual, logs)", "API testing (Postman/HTTP status codes)", "SQL basics & HTML/CSS selectors"],
    goodToHaveSkills: ["Playwright / Cypress / Selenium", "Java, Python, or JavaScript/TypeScript", "CI/CD test integration"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude 2) Testing fundamentals (SDLC, STLC, severity vs priority) + basic coding/SQL 3) HR.",
      productAndSaasCompanies: "1) Live exploratory testing of a web feature + automation coding task 2) Edge-case & API testing deep dive 3) Team fit.",
      startupsAndMidsize: "1) Test a real staging app and file bug reports + write a small Playwright/API script 2) Discussion with engineering lead.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "Give an example of a high-severity, low-priority bug and a low-severity, high-priority bug.",
        whatStrongAnswersInclude: "Severity = technical/functional impact; Priority = business urgency to fix.",
      },
      {
        round: "Scenario",
        question: "Design 6 test cases (positive and negative) for a resume file upload button allowing PDF/DOCX up to 5 MB.",
        whatStrongAnswersInclude: "Valid PDF/DOCX, >5MB file, 0-byte empty file, renamed .txt-to-.pdf spoofed file, legacy .doc, double-click during upload.",
      },
    ],
  },
  {
    id: "cloud-devops",
    title: "Cloud / DevOps Engineer",
    aliases: ["devops", "cloud", "aws", "azure", "gcp", "sre", "docker", "kubernetes"],
    category: "tech",
    summary: "Automates build/deploy pipelines, cloud infrastructure, monitoring, security, and uptime.",
    entryPaths: ["CS/IT/ECE graduates or system admins with Linux, networking, Docker, GitHub Actions, and cloud free-tier labs"],
    mustHaveSkills: ["Linux commands & shell scripting", "Networking basics (DNS, HTTP/HTTPS, ports, SSH, firewalls)", "Git & CI/CD pipelines", "Docker containers", "One cloud provider (AWS/GCP/Azure)"],
    goodToHaveSkills: ["Terraform (IaC)", "Kubernetes basics", "Logging & monitoring", "PostgreSQL backups & secrets management"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude + Linux/Networking MCQs 2) Technical round on OS, cloud services, Docker, troubleshooting 3) HR.",
      productAndSaasCompanies: "1) Practical troubleshooting / scripting lab 2) CI/CD, security, reliability & observability architecture 3) Behavioral.",
      startupsAndMidsize: "1) Containerize & deploy a sample app with CI checks and health endpoint 2) Cost/security review.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "What is the difference between a Docker image, a container, and a volume?",
        whatStrongAnswersInclude: "Read-only template vs running isolated process vs persistent storage across restarts.",
      },
      {
        round: "Scenario",
        question: "A live Next.js app returns 500 only on production after a deploy, while local works. How do you debug systematically?",
        whatStrongAnswersInclude: "Check runtime logs, health endpoint, missing production env vars, DB migrations/permissions, rollback readiness.",
      },
    ],
  },
  {
    id: "cybersecurity-soc",
    title: "Cybersecurity / SOC Analyst",
    aliases: ["cybersecurity", "security", "soc analyst", "ethical hacking", "infosec", "appsec"],
    category: "tech",
    summary: "Monitors security alerts, finds vulnerabilities, hardens authentication/permissions, and prevents data leaks.",
    entryPaths: ["CS/IT/Networking students with strong TCP/IP, OWASP Top 10, Linux, and documented home labs/CTF writeups"],
    mustHaveSkills: ["TCP/IP, DNS, HTTP/TLS fundamentals", "OWASP Top 10 web vulnerabilities (XSS, SQLi, IDOR, CSRF)", "Linux & Windows log analysis", "Authentication & least-privilege concepts"],
    goodToHaveSkills: ["SIEM tools", "Wireshark / Burp Suite basics", "Python/Bash automation"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude + Networking/Security basics 2) Scenario questions on phishing, ports, OWASP, SIEM alerts 3) HR.",
      productAndSaasCompanies: "1) Code/request review for security flaws (IDOR, injection, leaked secrets) 2) Threat modeling & incident response 3) Manager.",
      startupsAndMidsize: "1) Practical vulnerability assessment or log triage exercise 2) Security engineering discussion.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "How is IDOR (Broken Object Level Authorization) different from XSS, and how do you prevent IDOR in a REST API?",
        whatStrongAnswersInclude: "Checking ownership (`eq('user_id', authUser.id)` + DB RLS) on every read/write instead of trusting client IDs.",
      },
      {
        round: "Scenario",
        question: "An employee clicks a suspicious link and enters credentials. What immediate containment steps do you recommend?",
        whatStrongAnswersInclude: "Revoke active sessions/tokens, reset password + enforce MFA, inspect audit logs for unauthorized access, isolate device if needed.",
      },
    ],
  },
  {
    id: "ui-ux-designer",
    title: "UI/UX & Product Designer",
    aliases: ["ui/ux", "ux designer", "ui designer", "product designer", "figma", "designer"],
    category: "design",
    summary: "Researches user needs, designs intuitive user flows, wireframes, and accessible interfaces in Figma.",
    entryPaths: ["Design, Engineering, Arts, or self-taught candidates with 2-3 problem-solving case studies showing before/after user flows"],
    mustHaveSkills: ["Figma (components, auto-layout, prototyping)", "User flows & information architecture", "Visual hierarchy, typography & spacing", "Mobile-first & accessibility contrast awareness"],
    goodToHaveSkills: ["Usability testing", "Design systems", "Basic HTML/CSS understanding"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Portfolio review 2) UI/UX principles, heuristics, wireframe critique 3) HR.",
      productAndSaasCompanies: "1) Portfolio deep dive (1-2 case studies) 2) Take-home or whiteboard product redesign challenge 3) Cross-functional PM/Eng chat.",
      startupsAndMidsize: "1) Small Figma redesign task on their product 2) Iteration & user empathy review.",
    },
    interviewQuestions: [
      {
        round: "Scenario",
        question: "Users abandon an onboarding form at step 2 because it asks for too much info upfront. How would you redesign it?",
        whatStrongAnswersInclude: "Progressive disclosure, making non-essential fields optional, clear progress feedback, testing completion rate.",
      },
      {
        round: "Technical",
        question: "How do you hand off designs to developers so nothing breaks on small 375px mobile screens?",
        whatStrongAnswersInclude: "Auto-layout, spacing tokens, empty/loading/error states documented, contrast & tap-target checks.",
      },
    ],
  },
  {
    id: "digital-marketing",
    title: "Digital Marketing & Growth Associate",
    aliases: ["digital marketing", "seo", "social media", "performance marketing", "content marketing", "growth"],
    category: "business",
    summary: "Drives user acquisition and engagement through SEO, content, paid ads, email, and analytics tracking.",
    entryPaths: ["Any stream (Commerce, Arts, Management, Engineering) with real campaign metrics, blog/social growth case studies, or Google/HubSpot certs"],
    mustHaveSkills: ["SEO basics (search intent, on-page structure)", "Content & copywriting clarity", "Google Analytics / funnel metrics (CTR, CAC, conversion rate)", "Meta/Google Ads fundamentals"],
    goodToHaveSkills: ["Email lifecycle campaigns", "Excel / Sheets campaign reporting", "Canva / short-form video scripting"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Written communication/copy test 2) Campaign metrics & SEO fundamentals interview 3) HR.",
      productAndSaasCompanies: "1) Funnel audit / content growth assignment 2) Metrics reasoning (CTR vs conversion) 3) Team fit.",
      startupsAndMidsize: "1) Create a 30-day launch or social campaign plan for their product 2) Founder review.",
    },
    interviewQuestions: [
      {
        round: "Scenario",
        question: "An ad has high clicks (4% CTR) but almost zero signups on the landing page. Where is the problem and what would you test?",
        whatStrongAnswersInclude: "Message mismatch between ad and page, slow mobile load, unclear CTA, or friction in signup form.",
      },
      {
        round: "HR / Behavioral",
        question: "Show me a campaign, page, or post you created and what metric proved it worked (or didn't).",
        whatStrongAnswersInclude: "Goal, audience, execution, real numbers, and concrete lesson learned.",
      },
    ],
  },
  {
    id: "finance-accounting",
    title: "Financial Analyst / Accounting Associate",
    aliases: ["finance", "financial analyst", "accounting", "accountant", "b.com", "tally", "gst", "audit", "commerce"],
    category: "commerce",
    summary: "Manages financial statements, budgeting, reconciliation, tax/GST compliance, and variance analysis.",
    entryPaths: ["B.Com, BBA Finance, M.Com, MBA Finance, CA/CMA inter with strong Excel and financial statement fundamentals"],
    mustHaveSkills: ["Accounting principles (P&L, Balance Sheet, Cash Flow)", "Advanced Excel (VLOOKUP/XLOOKUP, Pivot tables, IF/SUMIFS)", "Reconciliation & variance checks", "Tally / GST / TDS fundamentals (for Indian accounting roles)"],
    goodToHaveSkills: ["Financial modeling basics", "Power BI", "SQL basics for fintech/ops roles"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Numerical aptitude & accounting test 2) Journal entries, ratios, Excel formulas 3) HR.",
      productAndSaasCompanies: "1) Excel case test (reconcile messy ledger) 2) Unit economics & cash-flow questions 3) Finance lead chat.",
      startupsAndMidsize: "1) Practical Excel + GST/invoice reconciliation scenario 2) Accuracy & ownership check.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "If a company shows strong net profit on its P&L, why can it still run out of cash? Walk through the three statements.",
        whatStrongAnswersInclude: "Accrual vs cash timing, unpaid receivables (working capital), debt repayments or heavy capex not on P&L.",
      },
      {
        round: "Technical",
        question: "Which Excel formula helps compare 2,000 bank statement rows against 2,000 invoice rows to find missing entries?",
        whatStrongAnswersInclude: "XLOOKUP / VLOOKUP / COUNTIF + Pivot comparison on unique invoice IDs and amounts.",
      },
    ],
  },
  {
    id: "business-analyst-pm",
    title: "Business Analyst / Associate Product Manager",
    aliases: ["business analyst", "product manager", "apm", "ba", "product analyst", "requirements"],
    category: "business",
    summary: "Translates user and business problems into clear product requirements, workflows, and measurable metrics.",
    entryPaths: ["Engineering, Commerce, Management, or Arts graduates with product teardowns, SQL/Excel basics, and strong communication"],
    mustHaveSkills: ["Structured problem solving & PRDs/user stories", "User funnel metrics & prioritization", "SQL / Excel data lookup", "Clear stakeholder communication"],
    goodToHaveSkills: ["Wireframing in Figma", "Process flowcharts", "A/B experiment design"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Aptitude & communication 2) SDLC, Agile user stories, requirement elicitation, SQL basics 3) Client-facing HR.",
      productAndSaasCompanies: "1) Product teardown / root-cause case ('Checkout drop-off increased') 2) Product sense & prioritization 3) Leadership fit.",
      startupsAndMidsize: "1) Take-home product spec or feature improvement deck 2) Trade-off defense with founders.",
    },
    interviewQuestions: [
      {
        round: "Scenario",
        question: "Suppose candidate signups on a job app stay high, but 60% leave before uploading a resume. How do you investigate and prioritize fixes?",
        whatStrongAnswersInclude: "Segment by device/step, qualitative feedback, identify friction (errors, long forms, fear of privacy), rank fixes by impact vs effort.",
      },
      {
        round: "HR / Behavioral",
        question: "Tell me about a time two people disagreed on what to build or do next, and how you resolved it.",
        whatStrongAnswersInclude: "Listening to both goals, using evidence/data instead of opinion, reaching clear aligned decision.",
      },
    ],
  },
  {
    id: "hr-talent",
    title: "HR / Talent Acquisition Associate",
    aliases: ["hr", "human resources", "recruiter", "talent acquisition", "people operations"],
    category: "operations",
    summary: "Sources and screens candidates, coordinates interviews, manages onboarding, and supports employee policies.",
    entryPaths: ["Any graduate, BBA/MBA HR with strong written/spoken communication, coordination skills, and recruiting/internship projects"],
    mustHaveSkills: ["Structured candidate screening & interview scheduling", "Clear email & phone communication", "Boolean search & resume shortlisting", "Excel/Sheets pipeline tracking & confidentiality"],
    goodToHaveSkills: ["ATS tools", "Onboarding & labor compliance basics", "Employer branding"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Verbal/written English check 2) Situational HR & screening role-play 3) HR Manager.",
      productAndSaasCompanies: "1) Sourcing/screening task (shortlist 3 resumes from 10 against a JD) 2) Stakeholder coordination & candidate experience 3) Team fit.",
      startupsAndMidsize: "1) Mock screening call or JD drafting exercise 2) Culture & ownership chat.",
    },
    interviewQuestions: [
      {
        round: "Scenario",
        question: "A hiring manager wants 5 years of experience in a niche skill for a junior budget. How do you handle that conversation?",
        whatStrongAnswersInclude: "Share market evidence politely, separate must-have from nice-to-have skills, propose trainable adjacent profiles.",
      },
      {
        round: "HR / Behavioral",
        question: "How do you judge whether a fresher resume is genuinely strong versus padded with buzzwords?",
        whatStrongAnswersInclude: "Look for concrete projects, clear explanation of their specific role, real outcomes, and consistency.",
      },
    ],
  },
  {
    id: "sales-bd",
    title: "Business Development / Sales Associate",
    aliases: ["sales", "business development", "bda", "account executive", "inside sales"],
    category: "business",
    summary: "Researches leads, understands customer needs, pitches solutions clearly, and closes or hands off deals.",
    entryPaths: ["Any graduate with persuasive communication, resilience, active listening, and campus/club sponsorship or sales experience"],
    mustHaveSkills: ["Discovery questions & active listening", "Clear value-based pitching", "Objection handling & follow-up discipline", "CRM / pipeline hygiene"],
    goodToHaveSkills: ["Cold email & LinkedIn outreach", "B2B SaaS vs B2C demo structure", "Negotiation"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Group discussion / communication check 2) Mock pitch ('Sell this product to me') 3) Sales lead interview.",
      productAndSaasCompanies: "1) Cold outreach / discovery role-play 2) Handling price/competitor objections 3) Coachability check.",
      startupsAndMidsize: "1) Live mock discovery call + email writing test 2) Target/drive discussion.",
    },
    interviewQuestions: [
      {
        round: "Scenario",
        question: "A prospect says 'Your product is too expensive, we'll stick to spreadsheets.' How do you respond?",
        whatStrongAnswersInclude: "Acknowledge calmly, ask what spreadsheets currently cost them in errors/hours, tie value to their exact pain point.",
      },
      {
        round: "HR / Behavioral",
        question: "Tell me about a time you handled repeated rejections and still stayed motivated.",
        whatStrongAnswersInclude: "Specific goal, what changed in your approach after feedback, measurable persistence.",
      },
    ],
  },
  {
    id: "customer-support-ops",
    title: "Customer Success / Technical Support & Operations",
    aliases: ["customer support", "customer success", "operations", "tech support", "process associate"],
    category: "operations",
    summary: "Helps users solve problems empathetically, escalates bugs accurately, and improves onboarding and retention.",
    entryPaths: ["Any graduate or diplomat with clear written/spoken English, patience, and basic tool/troubleshooting habits"],
    mustHaveSkills: ["Empathetic, clear written and spoken communication", "Structured troubleshooting & reproducing issues", "CRM/ticketing tools & SLA prioritization", "Excel/Sheets reporting"],
    goodToHaveSkills: ["Basic SQL or API logs reading", "Customer onboarding playbooks", "Multilingual support (e.g. Tamil/Hindi/Telugu + English)"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Typing, grammar & comprehension test 2) Voice/mock customer handling round 3) Ops manager.",
      productAndSaasCompanies: "1) Written ticket-reply exercise (angry customer or bug report) 2) Root-cause debugging mindset 3) Empathy/team round.",
      startupsAndMidsize: "1) Sample customer email + bug escalation exercise 2) Cross-team fit.",
    },
    interviewQuestions: [
      {
        round: "Scenario",
        question: "An upset customer emails saying 'Your app lost my uploaded file and broke my interview prep!' Write your first 3-sentence response.",
        whatStrongAnswersInclude: "Empathize immediately without defensiveness, tell them what step you are checking right now, give a clear timeline for update.",
      },
      {
        round: "Technical",
        question: "What details should you collect before escalating a customer bug to engineering?",
        whatStrongAnswersInclude: "User ID/time, exact steps to reproduce, browser/device, screenshot or network/error message.",
      },
    ],
  },
  {
    id: "core-engineering",
    title: "Core Engineering (Mechanical / EEE / ECE / Embedded)",
    aliases: ["mechanical", "electrical", "ece", "eee", "embedded", "cad", "iot", "core engineering"],
    category: "core",
    summary: "Designs, tests, or maintains physical, electrical, automotive, manufacturing, or embedded hardware-software systems.",
    entryPaths: ["Diploma or B.E./B.Tech in Mechanical, EEE, ECE, Mechatronics with hands-on lab/CAD/embedded projects or apprenticeships"],
    mustHaveSkills: ["Core domain fundamentals (circuits/thermodynamics/CAD/microcontrollers)", "Reading engineering drawings/datasheets", "Safety, testing & root-cause quality checks (5-Why/FMEA)", "Technical documentation"],
    goodToHaveSkills: ["SolidWorks/AutoCAD or Embedded C/ESP32/STM32", "MATLAB/PLC basics", "Six Sigma / lean manufacturing basics"],
    typicalHiringRounds: {
      serviceAndItCompanies: "1) Technical + Numerical Aptitude 2) Core subject fundamentals + final-year project schematics/testing 3) HR.",
      productAndSaasCompanies: "1) Core theory + circuit/CAD/C test 2) Hands-on debugging, tolerances, datasheet reading 3) Engineering manager.",
      startupsAndMidsize: "1) Prototype/BOM/test-bench walkthrough of hardware/CAD projects 2) Practical shop-floor or lab fit.",
    },
    interviewQuestions: [
      {
        round: "Technical",
        question: "Walk through your final-year or lab project: what design constraints did you face and how did you test failure cases?",
        whatStrongAnswersInclude: "Real measurements, tolerances, power/load limits, trade-offs, and test results.",
      },
      {
        round: "Scenario",
        question: "A component passes lab testing at room temperature but fails on the customer site. How do you investigate?",
        whatStrongAnswersInclude: "Check environment factors (heat, vibration, voltage spikes, dust), compare field vs lab conditions, isolate root cause.",
      },
    ],
  },
];

export function searchCareerBank(query: string, limit = 3): RoleGuideEntry[] {
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return ROLE_AND_INTERVIEW_BANK.slice(0, limit);
  }
  const tokens = clean.split(/[^a-z0-9+#.]+/).filter((t) => t.length >= 2);

  const scored = ROLE_AND_INTERVIEW_BANK.map((entry) => {
    let score = 0;
    const hayTitle = entry.title.toLowerCase();
    const hayAliases = entry.aliases.join(" ").toLowerCase();
    const haySkills = [...entry.mustHaveSkills, ...entry.goodToHaveSkills]
      .join(" ")
      .toLowerCase();

    if (hayTitle.includes(clean)) score += 10;
    if (entry.aliases.some((a) => clean.includes(a) || a.includes(clean))) score += 8;

    for (const tok of tokens) {
      if (hayTitle.includes(tok)) score += 4;
      if (hayAliases.includes(tok)) score += 3;
      if (haySkills.includes(tok)) score += 2;
      if (entry.summary.toLowerCase().includes(tok)) score += 1;
    }

    return { entry, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return ROLE_AND_INTERVIEW_BANK.slice(0, limit);
  }
  return scored.slice(0, limit).map((s) => s.entry);
}

export async function fetchCompanyOverview(companyName: string): Promise<{
  title: string;
  summary: string;
  sourceUrl: string;
} | null> {
  const clean = companyName.trim().slice(0, 80);
  if (!clean) return null;

  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(
      clean
    )}&limit=1&namespace=0&format=json`;
    const sRes = await fetch(searchUrl, {
      headers: { "User-Agent": "CandidateAI/1.0" },
      signal: AbortSignal.timeout(2500),
    });
    if (!sRes.ok) return null;
    const searchJson = (await sRes.json()) as [string, string[], string[], string[]];
    const matchedTitle = searchJson?.[1]?.[0];
    if (!matchedTitle) return null;

    const summaryRes = await fetch(
      `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
        matchedTitle.replace(/\s+/g, "_")
      )}`,
      {
        headers: { "User-Agent": "CandidateAI/1.0" },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (!summaryRes.ok) return null;
    const summaryJson = (await summaryRes.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
    };
    if (!summaryJson.extract) return null;

    return {
      title: summaryJson.title ?? matchedTitle,
      summary: summaryJson.extract.slice(0, 650),
      sourceUrl:
        summaryJson.content_urls?.desktop?.page ??
        `https://en.wikipedia.org/wiki/${encodeURIComponent(matchedTitle)}`,
    };
  } catch {
    return null;
  }
}
