#!/usr/bin/env node
// Build the paid PDFs and the 1080x1080 product covers for First Salary Club.
//   paid/fresher-resume-pack.pdf
//   paid/interview-question-bank.pdf
//   covers/*.png
// Run AFTER build_docx.py (it embeds thumbnails of the resume template previews).
//   node build_pdfs.js
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT = __dirname;
const BUILD = path.join(ROOT, 'build');
const FONT_CSS = 'file:///home/user/Siddharth-Si/instagram/03-design/fonts/poppins.css';
fs.mkdirSync(BUILD, { recursive: true });
fs.mkdirSync(path.join(ROOT, 'covers'), { recursive: true });

const resume = require('./content/resume');
const iv = require('./content/interview');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// highlight [placeholders]
const ph = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<span class="ph">[$1]</span>');
const nl = (s) => ph(s).replace(/\n/g, '<br>');

const BASE_CSS = `
@import url('${FONT_CSS}');
:root{--indigo:#1B1F3B;--lime:#C6F432;--coral:#FF6B6B;--green:#22C55E;--ink:#1B1F3B;--muted:#5A5F7A;--soft:#F3F4F8;}
@page{size:A4;margin:16mm 15mm 18mm 15mm;}
*{box-sizing:border-box}
html,body{margin:0;padding:0;font-family:'Poppins',sans-serif;color:var(--ink);font-size:9.6pt;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact;background:#fff}
h1,h2,h3{margin:0;line-height:1.2}
@page:first{margin:0}
.cover{page-break-after:always;height:296mm;margin:0;padding:26mm 20mm;background:var(--indigo);color:#fff;position:relative;overflow:hidden}
.cover .tag{display:inline-block;background:var(--lime);color:var(--indigo);font-weight:700;padding:4px 14px;border-radius:30px;font-size:10pt;letter-spacing:.5px}
.cover h1{font-size:44pt;font-weight:800;margin-top:22mm;line-height:1.05}
.cover h1 em{font-style:normal;color:var(--lime)}
.cover .sub{font-size:13pt;margin-top:8mm;color:#D8DAEA;max-width:150mm}
.cover .stats{display:flex;gap:8mm;margin-top:16mm}
.cover .stat{border:2px solid var(--lime);border-radius:12px;padding:5mm 6mm;min-width:36mm}
.cover .stat b{display:block;font-size:22pt;color:var(--lime);font-weight:800}
.cover .brand{position:absolute;bottom:20mm;left:20mm;font-weight:700;font-size:12pt}
.cover .brand span{color:var(--lime)}
.cover .blob{position:absolute;right:-40mm;top:-40mm;width:140mm;height:140mm;border-radius:50%;background:var(--lime);opacity:.12}
.cover .blob2{position:absolute;right:20mm;bottom:-50mm;width:90mm;height:90mm;border-radius:50%;background:var(--coral);opacity:.25}
section{page-break-before:always}
.sec-head{background:var(--indigo);color:#fff;border-radius:12px;padding:6mm 7mm;margin-bottom:5mm;position:relative;overflow:hidden}
.sec-head .num{color:var(--lime);font-weight:800;font-size:10pt;letter-spacing:1px}
.sec-head h2{font-size:20pt;font-weight:800;margin-top:1mm}
.sec-head p{margin:2mm 0 0;color:#D8DAEA;font-size:9.5pt}
h3{font-size:12pt;font-weight:700;margin:5mm 0 2mm;color:var(--indigo)}
h3 .pill{background:var(--lime);border-radius:20px;padding:1px 9px;font-size:8.5pt;margin-left:6px;vertical-align:middle}
ol,ul{margin:0;padding-left:5.5mm}
li{margin-bottom:1.3mm;break-inside:avoid}
.ph{color:#4338CA;font-weight:600}
.card{background:var(--soft);border-radius:10px;padding:4mm 5mm;margin:3mm 0;break-inside:avoid}
.card.lime{background:#F4FDD6;border-left:5px solid var(--lime)}
.card.coral{background:#FFF0F0;border-left:5px solid var(--coral)}
.card.green{background:#E9FBEF;border-left:5px solid var(--green)}
.two{columns:2;column-gap:8mm}
.two li{break-inside:avoid}
table{width:100%;border-collapse:collapse;margin:2mm 0;font-size:9pt}
th{background:var(--indigo);color:#fff;text-align:left;padding:2mm 3mm;font-weight:600}
td{padding:2mm 3mm;border-bottom:1px solid #E1E3EE;vertical-align:top}
tr{break-inside:avoid}
tr:nth-child(even) td{background:#FAFAFD}
.toc{list-style:none;padding:0;counter-reset:t}
.toc li{display:flex;justify-content:space-between;border-bottom:1px dashed #C9CCDA;padding:2.2mm 0;font-size:11pt}
.toc li b{color:var(--indigo)}
.muted{color:var(--muted)}
.small{font-size:8.5pt}
.q{break-inside:avoid;border:1px solid #E1E3EE;border-radius:10px;padding:3mm 4mm;margin-bottom:3mm}
.q .qt{font-weight:700;font-size:10.3pt}
.q .qt span{display:inline-block;background:var(--indigo);color:var(--lime);border-radius:6px;padding:0 6px;margin-right:6px;font-size:8.5pt}
.q .row{margin-top:1mm}
.q .lbl{font-weight:700;font-size:8pt;text-transform:uppercase;letter-spacing:.5px;margin-right:4px}
.q .lbl.c{color:#4338CA}.q .lbl.f{color:#15803D}.q .lbl.a{color:#DC2626}
.verbs{display:grid;grid-template-columns:repeat(3,1fr);gap:3mm}
.verbs div{background:var(--soft);border-radius:10px;padding:3mm 4mm;break-inside:avoid}
.verbs b{display:block;color:var(--indigo);margin-bottom:1mm}
.thumbs{display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.thumbs figure{margin:0;border:1px solid #E1E3EE;border-radius:8px;padding:2mm;text-align:center;break-inside:avoid}
.thumbs img{height:92mm;max-width:100%;object-fit:contain;border:1px solid #eee}
.thumbs figcaption{font-size:8.5pt;font-weight:600;margin-top:1mm}
.email{font-family:'Poppins',sans-serif;background:#fff;border:1px solid #C9CCDA;border-radius:8px;padding:4mm 5mm;font-size:9pt;break-inside:avoid}
.email .subj{font-weight:700;border-bottom:1px solid #E1E3EE;padding-bottom:2mm;margin-bottom:2mm}
.end{background:var(--indigo);color:#fff;border-radius:12px;padding:8mm;margin-top:6mm;break-inside:avoid}
.end b{color:var(--lime)}
`;

function coverHtml({ tag, title, sub, stats }) {
  return `<div class="cover"><div class="blob"></div><div class="blob2"></div>
  <span class="tag">${tag}</span>
  <h1>${title}</h1><div class="sub">${sub}</div>
  <div class="stats">${stats.map(([n, l]) => `<div class="stat"><b>${n}</b>${l}</div>`).join('')}</div>
  <div class="brand">First Salary <span>Club</span> &nbsp;·&nbsp; @firstsalary.club</div></div>`;
}

function secHead(num, title, desc) {
  return `<div class="sec-head"><div class="num">${num}</div><h2>${title}</h2>${desc ? `<p>${desc}</p>` : ''}</div>`;
}

const LEGAL = (product) => `<p class="small muted">© First Salary Club (@firstsalary.club). This ${product} is for your personal use. Please do not share, resell or upload it publicly.
Bracketed text like <span class="ph">[120 users]</span> is a placeholder: replace it with your own real details. Never put numbers on a resume that you cannot explain in an interview.
This guide does not guarantee a job, interview or salary outcome.</p>`;

// -------------------------------------------------------------------------
// Resume pack
// -------------------------------------------------------------------------
function resumeHtml(thumbs) {
  const total = resume.bullets.reduce((a, b) => a + b.items.length, 0);
  let n = 0;
  const bulletSections = resume.bullets.map((r) => `
    <h3>${esc(r.role)} <span class="pill">${r.items.length} bullets</span></h3>
    <ol start="${n + 1}">${r.items.map((it) => { n++; return `<li>${ph(it)}</li>`; }).join('')}</ol>`).join('');

  return `<!doctype html><html><head><meta charset="utf-8"><title>Fresher Resume Pack</title><style>${BASE_CSS}</style></head><body>
  ${coverHtml({ tag: 'FRESHER RESUME PACK', title: 'Your first resume,<br><em>done right.</em>', sub: 'ATS-friendly templates, ' + total + ' role-wise bullet points, LinkedIn lines and cover emails for Indian students and freshers.', stats: [[total + '+', 'resume bullets'], ['4', 'Word templates'], ['9', 'job roles']] })}

  <section style="page-break-before:avoid">
  ${secHead('INSIDE', 'What is in this pack', 'Use it in this order: fix the basics, pick a template, write bullets, then polish LinkedIn.')}
  <ul class="toc">
    <li><b>1. How recruiters and ATS read your resume</b><span>Basics</span></li>
    <li><b>2. The 4 templates (with previews)</b><span>Word .docx</span></li>
    <li><b>3. The bullet formula + weak vs strong</b><span>Formula</span></li>
    <li><b>4. ${total} bullet points by role</b><span>9 roles</span></li>
    <li><b>5. Action verbs</b><span>60 verbs</span></li>
    <li><b>6. Project description formula</b><span>Template</span></li>
    <li><b>7. LinkedIn headline + About examples</b><span>Copy-adapt</span></li>
    <li><b>8. Cover email, referral ask and follow-up</b><span>3 emails</span></li>
    <li><b>9. Common resume mistakes</b><span>${resume.mistakes.length} fixes</span></li>
    <li><b>10. Final checklist</b><span>Before you hit send</span></li>
  </ul>
  <div class="card lime"><b>How to use the placeholders.</b> Anything in <span class="ph">[brackets]</span> is an example. Swap in your own project, tool and result.
  If you do not have a number, use an honest one you can defend ("about 3 hours a week", "used by my class of 60"), or describe the outcome without a number.</div>
  </section>

  <section>
  ${secHead('01', 'How your resume is actually read', 'Two readers: software that filters, and a human who skims.')}
  <div class="card"><b>Reader 1: the ATS (Applicant Tracking System).</b> Big companies and job portals parse your resume into fields and rank it by keywords from the job description.
  Fancy layouts, text boxes, icons and tables can scramble the parsed text.</div>
  <div class="card"><b>Reader 2: a recruiter with 6-10 seconds on the first pass.</b> They look at: name and role, education, the most recent experience/project, skills, and whether you used numbers.</div>
  <h3>ATS-friendly rules</h3><ul>${resume.atsTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
  <h3>The one-page fresher structure</h3>
  <table><tr><th>Section</th><th>What goes in</th><th>Tip</th></tr>
  <tr><td><b>Header</b></td><td>Name, city, phone, email, LinkedIn, GitHub/portfolio</td><td>No photo, DOB or address needed for most private jobs.</td></tr>
  <tr><td><b>Summary</b> (optional)</td><td>2 lines: who you are + target role + 1 proof</td><td>Tailor to each job.</td></tr>
  <tr><td><b>Education</b></td><td>Degree, college, years, CGPA; Class XII/X optional</td><td>Put this first as a fresher.</td></tr>
  <tr><td><b>Experience</b></td><td>Internships, part-time, freelance, articleship</td><td>3 bullets each, most recent first.</td></tr>
  <tr><td><b>Projects</b></td><td>2-3 best projects with links</td><td>Use the project formula (section 6).</td></tr>
  <tr><td><b>Skills</b></td><td>Grouped: languages, tools, domain</td><td>Only what you can be questioned on.</td></tr>
  <tr><td><b>Achievements / PoR</b></td><td>Ranks, hackathons, certifications, club roles</td><td>Quantify: "1st of 40 teams".</td></tr></table>
  </section>

  <section>
  ${secHead('02', 'The 4 resume templates', 'Editable Word files are in the resume-templates folder. All single-column and ATS-friendly.')}
  <p class="small muted">Open the .docx in Word or Google Docs, replace the bracketed text, delete sections you do not need, and export as PDF. Keep it to one page.</p>
  <div class="thumbs">${thumbs.map((t) => `<figure><img src="${t.src}"><figcaption>${esc(t.name)}</figcaption></figure>`).join('')}</div>
  </section>

  <section>
  ${secHead('03', 'The bullet point formula', 'Every bullet answers: what did you do, how, and what changed?')}
  <div class="card lime" style="font-size:12pt"><b>Action verb</b> + <b>what you did</b> + <b>tool / method</b> + <b>result (number or outcome)</b></div>
  <p>Example: <i>${ph('Reduced page load time from [4.1s] to [1.6s] by [lazy-loading images and caching API responses].')}</i></p>
  <h3>Weak vs strong</h3>
  <table><tr><th style="width:45%">Weak</th><th>Strong</th></tr>
  ${resume.weakToStrong.map(([w, s]) => `<tr><td>${esc(w)}</td><td>${ph(s)}</td></tr>`).join('')}</table>
  <h3>Where do numbers come from if you are a fresher?</h3>
  <ul><li>Users of your project (classmates, a club, downloads, GitHub stars).</li><li>Time saved, speed improved, errors reduced (measure before and after).</li>
  <li>Money: budget managed, sponsorship raised, cost saved.</li><li>Scale: rows of data, number of events, attendees, tickets handled.</li>
  <li>Rank: "2nd of 40 teams", "top 5%".</li></ul>
  <div class="card coral"><b>Honesty rule:</b> if a recruiter asks "how did you measure that?", you must have an answer. An honest small number beats an impressive fake one.</div>
  </section>

  <section>
  ${secHead('04', total + ' bullet points by role', 'Pick 3-5 that match what you really did, then rewrite them in your words with your details.')}
  ${bulletSections}
  </section>

  <section>
  ${secHead('05', 'Action verbs', 'Start every bullet with one. Avoid "responsible for", "worked on", "helped with".')}
  <div class="verbs">${Object.entries(resume.verbs).map(([k, v]) => `<div><b>${esc(k)}</b>${v.join(' · ')}</div>`).join('')}</div>
  <h3>Use the right tense</h3><ul><li>Past roles and finished projects: past tense (Built, Led).</li><li>Current role or ongoing project: present tense (Build, Lead).</li><li>Don't use "I" in bullets.</li></ul>

  <h3 style="margin-top:8mm">06 · Project description formula</h3>
  <div class="card lime" style="font-size:11pt"><b>${esc(resume.projectFormula.formula)}</b></div>
  <p>Example: <i>${ph(resume.projectFormula.example)}</i></p>
  <div class="card"><b>Layout for each project</b><ul>${resume.projectFormula.template.map((t) => `<li>${ph(t)}</li>`).join('')}</ul></div>
  <h3>Questions to answer before you write a project</h3>
  <ul><li>What problem did it solve, and for whom?</li><li>What exactly did <b>you</b> build (in a team project)?</li><li>What was the hardest part?</li><li>How do you know it worked (users, accuracy, speed, feedback)?</li><li>Is there a link someone can open in 10 seconds?</li></ul>
  </section>

  <section>
  ${secHead('07', 'LinkedIn headline + About', 'Your headline shows up in recruiter searches. Make it say what you do, not just "Student".')}
  <h3>Headline formula</h3>
  <div class="card lime">[Role you want / degree] | [2-4 key skills] | [one proof] | Open to [role type]</div>
  <ol>${resume.linkedinHeadlines.map((h) => `<li>${ph(h)}</li>`).join('')}</ol>
  ${resume.linkedinAbout.map((a) => `<h3>About example: ${esc(a.title)}</h3><div class="card">${nl(a.text)}</div>`).join('')}
  <h3>Quick LinkedIn checklist</h3>
  <ul class="two"><li>Clear, friendly photo with plain background</li><li>Custom URL (linkedin.com/in/firstname-lastname)</li><li>Banner with your field or a simple design</li><li>Featured: best project / certificate</li>
  <li>Skills that match your resume</li><li>"Open to work" visible to recruiters</li><li>2-3 recommendations from mentors/managers</li><li>Post about what you learn once in a while</li></ul>
  </section>

  <section>
  ${secHead('08', 'Cover email, referral ask and follow-up', 'Short, specific, polite. Attach your resume as a PDF named Firstname_Lastname_Resume.pdf.')}
  ${resume.coverEmails.map((e) => `<h3>${esc(e.title)}</h3><div class="email">${e.subject ? `<div class="subj">Subject: ${ph(e.subject)}</div>` : ''}${nl(e.body)}</div>`).join('')}
  </section>

  <section>
  ${secHead('09', 'Common resume mistakes', 'Fixing these alone puts you ahead of most fresher resumes.')}
  <table><tr><th style="width:38%">Mistake</th><th>Fix</th></tr>
  ${resume.mistakes.map(([m, f]) => `<tr><td><b>${esc(m)}</b></td><td>${esc(f)}</td></tr>`).join('')}</table>
  </section>

  <section>
  ${secHead('10', 'Final checklist before you hit send', '')}
  <ul style="list-style:'☐  ';font-size:10.5pt">
  <li>One page, single column, readable font (10-11pt)</li><li>Name, phone, professional email, LinkedIn on top</li><li>Education with CGPA and years</li>
  <li>Every bullet starts with an action verb</li><li>At least half the bullets have a result or number you can explain</li><li>5-8 keywords from this job description (that you truly have)</li>
  <li>Links are clickable and work</li><li>No typos (read it aloud once)</li><li>Consistent dates and formatting</li><li>Saved as PDF with a clear file name</li>
  <li>Tailored summary / skills for this specific role</li><li>Your LinkedIn says the same thing as your resume</li></ul>
  <div class="end"><b>Next step:</b> pair this with the <b>Interview Question Bank</b> so you are ready when the call comes. Follow <b>@firstsalary.club</b> for free salary, tax and career tips.</div>
  ${LEGAL('pack')}
  </section>
  </body></html>`;
}

// -------------------------------------------------------------------------
// Interview question bank
// -------------------------------------------------------------------------
function interviewHtml() {
  const techCount = iv.technical.reduce((a, t) => a + t.qs.length, 0);
  return `<!doctype html><html><head><meta charset="utf-8"><title>Interview Question Bank</title><style>${BASE_CSS}</style></head><body>
  ${coverHtml({ tag: 'INTERVIEW QUESTION BANK', title: 'Walk in prepared.<br><em>Walk out with the offer.</em>', sub: 'HR answer frameworks, aptitude shortcuts, role-wise technical questions, salary negotiation scripts and an offer-letter checklist for Indian freshers.', stats: [[iv.hr.length, 'HR questions'], [iv.aptitude.length, 'aptitude tips'], [techCount + '+', 'technical Qs']] })}

  <section style="page-break-before:avoid">
  ${secHead('INSIDE', 'What is in this bank', 'Frameworks, not scripts. Interviewers can spot memorised answers, so fill these in with your own stories.')}
  <ul class="toc">
    <li><b>1. "Tell me about yourself" formulas</b><span>3 formulas</span></li>
    <li><b>2. The STAR method + your story bank</b><span>Prep sheet</span></li>
    <li><b>3. ${iv.hr.length} HR questions with answer frameworks</b><span>HR round</span></li>
    <li><b>4. ${iv.aptitude.length} aptitude and logic tips</b><span>Online tests</span></li>
    <li><b>5. Role-wise technical questions</b><span>5 roles</span></li>
    <li><b>6. Salary negotiation scripts</b><span>7 scripts</span></li>
    <li><b>7. Questions to ask the interviewer</b><span>${iv.askThem.length} questions</span></li>
    <li><b>8. Offer-letter checklist + red flags</b><span>Before you sign</span></li>
    <li><b>9. Interview-day checklist</b><span>Online + in person</span></li>
  </ul>
  <div class="card lime"><b>How to practise:</b> pick 10 questions a day, answer out loud, record yourself on your phone, and keep each answer to 60-120 seconds.</div>
  </section>

  <section>
  ${secHead('01', '"Tell me about yourself" formulas', 'The first 90 seconds set the tone. Have one version ready for each type of role you apply for.')}
  ${iv.tmay.map((t) => `<h3>${esc(t.name)}</h3><ol>${t.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><div class="card">${ph(t.example)}</div>`).join('')}
  <div class="card coral"><b>Avoid:</b> family details ("My father is..."), hometown history, reading your resume aloud, or going past 2 minutes.</div>
  </section>

  <section>
  ${secHead('02', 'The STAR method + your story bank', 'Most behavioural questions can be answered with 6-8 well-prepared stories.')}
  <table><tr><th>Letter</th><th>Meaning</th><th>Time share</th></tr>
  <tr><td><b>S</b></td><td>Situation: where, when, context in 1-2 lines</td><td>10%</td></tr>
  <tr><td><b>T</b></td><td>Task: your goal or responsibility</td><td>10%</td></tr>
  <tr><td><b>A</b></td><td>Action: what YOU did, step by step (say "I", not "we")</td><td>60%</td></tr>
  <tr><td><b>R</b></td><td>Result: outcome, number, feedback + what you learned</td><td>20%</td></tr></table>
  <h3>Fill your story bank</h3>
  <table><tr><th style="width:32%">Story type</th><th>Your story (one line)</th></tr>
  ${['A challenge / problem you solved', 'Teamwork', 'Conflict or disagreement', 'Leadership / initiative', 'A failure or mistake', 'Working under pressure / deadline', 'Going beyond expectations', 'Learning something fast'].map((s) => `<tr><td><b>${s}</b></td><td style="height:11mm"></td></tr>`).join('')}</table>
  </section>

  <section>
  ${secHead('03', iv.hr.length + ' HR questions with answer frameworks', 'For each: what they are really checking, a framework to build your answer, and what to avoid.')}
  ${iv.hr.map((h, i) => `<div class="q"><div class="qt"><span>${i + 1}</span>${esc(h.q)}</div>
    <div class="row"><span class="lbl c">They check</span>${esc(h.check)}</div>
    <div class="row"><span class="lbl f">Framework</span>${ph(h.frame)}</div>
    <div class="row"><span class="lbl a">Avoid</span>${esc(h.avoid)}</div></div>`).join('')}
  </section>

  <section>
  ${secHead('04', iv.aptitude.length + ' aptitude and logic tips', 'For TCS NQT, Infosys, Wipro, Accenture, AMCAT, eLitmus and similar online tests. Patterns change every season, so check the latest pattern before your test.')}
  <div class="card green"><b>4-week plan:</b> Week 1 quant basics (percentages, ratios, averages, profit/loss). Week 2 time-speed-work + number system. Week 3 logical reasoning + verbal. Week 4 full timed mocks + error log revision.</div>
  <ol class="two" style="font-size:8.9pt;line-height:1.42">${iv.aptitude.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>
  </section>

  <section>
  ${secHead('05', 'Role-wise technical questions', 'Common fresher-level questions. Prepare a 1-minute answer for each and connect it to your own project where you can.')}
  ${iv.technical.map((t) => `<h3>${esc(t.role)} <span class="pill">${t.qs.length}</span></h3><ol class="two">${t.qs.map((q) => `<li>${ph(q)}</li>`).join('')}</ol>`).join('')}
  <div class="card"><b>When you don't know an answer:</b> say what you do know, explain how you would find out, and don't bluff. "I haven't used that yet, but here is how I would approach it..." is a fine answer.</div>
  </section>

  <section>
  ${secHead('06', 'Salary negotiation scripts for freshers', 'Be polite, use data, and only cite offers that are real.')}
  <div class="card lime"><b>Know your numbers first.</b> Research the role on Glassdoor, AmbitionBox, LinkedIn and with seniors. Use the free <b>CTC to in-hand calculator</b> so you compare in-hand salary, not just CTC.</div>
  ${iv.negotiation.map((n) => `<h3>${esc(n.when)}</h3><div class="card">${ph(n.script)}</div>`).join('')}
  </section>

  <section>
  ${secHead('07', 'Questions to ask the interviewer', 'Ask 2-3. It shows interest and helps you decide if the job is right for you.')}
  <ol>${iv.askThem.map((q) => `<li>${esc(q)}</li>`).join('')}</ol>
  <div class="card coral"><b>Don't ask in the first round:</b> "How many leaves do I get?", "Can I work from home every day?", or anything easily found on their website. Save policy questions for HR after the offer.</div>
  </section>

  <section>
  ${secHead('08', 'Offer-letter checklist', 'Read every line before you sign. It is normal and professional to ask HR to clarify.')}
  <table><tr><th style="width:28%">Check</th><th>What to look for / ask</th></tr>
  ${iv.offerChecklist.map(([a, b]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td></tr>`).join('')}</table>
  <div class="card coral"><b>Red flags (possible job scam):</b><ul>${iv.redFlags.map((r) => `<li>${esc(r)}</li>`).join('')}</ul>
  Genuine employers do not charge candidates to get hired. Verify the company on the MCA website and through its official careers page.</div>
  </section>

  <section>
  ${secHead('09', 'Interview-day checklist', '')}
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5mm"><div class="card"><h3 style="margin-top:0">Online interview</h3><ul style="list-style:'☐  '">
  <li>Test camera, mic and internet 30 minutes before</li><li>Laptop charged and plugged in; phone hotspot as backup</li><li>Plain background, light in front of you</li>
  <li>Close other tabs and silence notifications</li><li>Resume, job description and notes open in one window</li><li>Join 5 minutes early</li></ul></div>
  <div class="card"><h3 style="margin-top:0">In-person interview</h3><ul style="list-style:'☐  '">
  <li>2 printed copies of your resume</li><li>Original + photocopies of marksheets and ID (if asked)</li><li>Formal or smart-casual clothes, ironed</li>
  <li>Reach 15 minutes early</li><li>Pen and a small notebook</li><li>Know the interviewer's name and the round</li></ul></div>
  <div class="card"><h3 style="margin-top:0">After the interview</h3><ul style="list-style:'☐  '"><li>Send a short thank-you email within 24 hours</li><li>Note the questions you were asked</li><li>Follow up politely after the time they gave you</li></ul></div></div>
  <div class="end"><b>You've got this.</b> Pair this bank with the <b>Fresher Resume Pack</b> and the free <b>CTC calculator</b>. Follow <b>@firstsalary.club</b> for more.</div>
  ${LEGAL('question bank')}
  </section>
  </body></html>`;
}

// -------------------------------------------------------------------------
// Covers 1080x1080
// -------------------------------------------------------------------------
const COVERS = [
  { file: 'ctc-calculator', price: 'FREE', kicker: 'EXCEL CALCULATOR', title: 'CTC → <em>In&#8209;hand</em> Calculator', sub: 'See your real monthly salary + old vs new tax regime', points: ['FY 2026-27 rules', 'Live formulas', 'Old vs new regime'], mock: 'xlsx' },
  { file: 'budget-sheet', price: 'FREE', kicker: 'EXCEL TEMPLATE', title: 'First Salary <em>Budget</em> Sheet', sub: '50/30/20 split, emergency fund and SIP planner', points: ['Auto 50/30/20', 'Charts', '12-month tracker'], mock: 'budget' },
  { file: 'resume-pack', price: '₹99', kicker: 'PDF + WORD TEMPLATES', title: 'Fresher <em>Resume</em> Pack', sub: '4 ATS-friendly templates + 126 role-wise bullet points', points: ['4 .docx templates', '9 job roles', 'LinkedIn + emails'], mock: 'resume' },
  { file: 'interview-bank', price: '₹149', kicker: 'PDF GUIDE', title: 'Interview <em>Question</em> Bank', sub: 'HR frameworks, aptitude, technical Qs, negotiation scripts', points: ['40 HR questions', '30 aptitude tips', 'Offer checklist'], mock: 'qa' },
  { file: 'bundle', price: '₹199', kicker: 'COMPLETE BUNDLE', title: 'First Job <em>Starter</em> Bundle', sub: 'Resume Pack + Interview Bank + both free tools', points: ['Save ₹49', 'Everything included', 'Instant download'], mock: 'bundle' },
];

function mock(kind) {
  const bar = (w, c = '#E1E3EE') => `<div style="height:14px;width:${w}%;background:${c};border-radius:7px;margin:9px 0"></div>`;
  if (kind === 'xlsx' || kind === 'budget') {
    const rows = kind === 'xlsx'
      ? [['Annual CTC', '₹6,00,000'], ['Gross salary', '₹5,64,000'], ['Tax (new)', '₹0'], ['Tax (old)', '₹0'], ['In-hand / month', '₹43,800']]
      : [['Needs 50%', '₹17,500'], ['Wants 30%', '₹10,500'], ['Savings 20%', '₹7,000'], ['Emergency fund', '6 months'], ['SIP', '₹2,500']];
    return `<div class="sheet">${rows.map(([a, b], i) => `<div class="r ${i === rows.length - 1 ? 'hl' : ''}"><span>${a}</span><b>${b}</b></div>`).join('')}</div>`;
  }
  if (kind === 'resume') return `<div class="paper"><div style="height:22px;width:55%;background:#1B1F3B;border-radius:6px;margin:0 auto 10px"></div>${bar(80)}<div class="hd"></div>${bar(95)}${bar(88)}${bar(70)}<div class="hd"></div>${bar(92)}${bar(85)}${bar(60)}<div class="hd"></div>${bar(75)}${bar(90)}</div>`;
  if (kind === 'qa') return `<div class="paper">${['Tell me about yourself.', 'Why should we hire you?', 'Your biggest weakness?', 'Salary expectations?'].map((q, i) => `<div class="qa"><span>${i + 1}</span>${q}</div>${bar(85)}`).join('')}</div>`;
  return `<div class="stack"><div class="paper p1"></div><div class="paper p2"></div><div class="paper p3"><div class="qa"><span>✓</span>Resume Pack</div><div class="qa"><span>✓</span>Interview Bank</div><div class="qa"><span>✓</span>CTC Calculator</div><div class="qa"><span>✓</span>Budget Sheet</div></div></div>`;
}

function coverPng(c) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  @import url('${FONT_CSS}');
  *{box-sizing:border-box;margin:0;padding:0}
  body{width:1080px;height:1080px;background:#1B1F3B;font-family:'Poppins',sans-serif;color:#fff;position:relative;overflow:hidden}
  .blob{position:absolute;width:620px;height:620px;border-radius:50%;background:#C6F432;opacity:.10;right:-200px;top:-200px}
  .blob2{position:absolute;width:380px;height:380px;border-radius:50%;background:#FF6B6B;opacity:.18;left:-140px;bottom:-160px}
  .wrap{position:absolute;inset:70px;display:flex;flex-direction:column}
  .top{display:flex;justify-content:space-between;align-items:center}
  .kicker{font-weight:700;letter-spacing:3px;font-size:22px;color:#C6F432}
  .price{background:#C6F432;color:#1B1F3B;font-weight:800;font-size:40px;padding:8px 30px;border-radius:50px}
  h1{font-size:86px;font-weight:800;line-height:1.02;margin-top:36px;max-width:560px}
  h1 em{font-style:normal;color:#C6F432}
  .sub{font-size:28px;color:#D8DAEA;margin-top:22px;max-width:520px;line-height:1.35}
  .pts{margin-top:auto;display:flex;gap:14px;flex-wrap:wrap}
  .pts div{border:2px solid #C6F432;border-radius:40px;padding:10px 22px;font-size:22px;font-weight:600}
  .brand{margin-top:30px;font-size:24px;font-weight:700}.brand span{color:#C6F432}
  .mock{position:absolute;right:70px;top:250px;width:380px}
  .paper{background:#fff;border-radius:18px;padding:28px;box-shadow:0 30px 60px rgba(0,0,0,.35);transform:rotate(4deg);color:#1B1F3B}
  .hd{height:10px;width:35%;background:#C6F432;border-radius:5px;margin:18px 0 4px}
  .qa{font-size:19px;font-weight:700;margin-top:12px;display:flex;align-items:center;gap:10px}
  .qa span{background:#1B1F3B;color:#C6F432;border-radius:8px;min-width:30px;height:30px;display:inline-flex;align-items:center;justify-content:center;font-size:16px}
  .sheet{background:#fff;border-radius:18px;padding:18px;box-shadow:0 30px 60px rgba(0,0,0,.35);transform:rotate(4deg);color:#1B1F3B}
  .sheet .r{display:flex;justify-content:space-between;padding:16px 14px;border-bottom:2px solid #EEF0F6;font-size:21px}
  .sheet .r.hl{background:#C6F432;border-radius:10px;border:none;margin-top:8px}
  .stack{position:relative;height:460px}
  .stack .paper{position:absolute;width:330px;height:420px}
  .p1{transform:rotate(-8deg);left:0;top:20px;background:#FF6B6B!important}
  .p2{transform:rotate(-2deg);left:20px;top:10px;background:#22C55E!important}
  .p3{transform:rotate(6deg);left:40px;top:0}
  </style></head><body><div class="blob"></div><div class="blob2"></div>
  <div class="wrap"><div class="top"><div class="kicker">${c.kicker}</div><div class="price">${c.price}</div></div>
  <h1>${c.title}</h1><div class="sub">${c.sub}</div>
  <div class="pts">${c.points.map((p) => `<div>${p}</div>`).join('')}</div>
  <div class="brand">First Salary <span>Club</span> · @firstsalary.club</div></div>
  <div class="mock">${mock(c.mock)}</div></body></html>`;
}

const FOOTER = (label) => `<div style="width:100%;font-size:7.5pt;color:#8A8FA8;padding:0 15mm;display:flex;justify-content:space-between;font-family:Arial,sans-serif">
<span>First Salary Club · @firstsalary.club · ${label}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

async function main() {
  // Thumbnails of resume template previews
  const prevDir = path.join(ROOT, 'paid', 'resume-templates', 'previews');
  const thumbs = [];
  if (fs.existsSync(prevDir)) {
    for (const f of fs.readdirSync(prevDir).filter((x) => x.endsWith('.pdf')).sort()) {
      const base = path.join(BUILD, 'thumb-' + f.replace('.pdf', ''));
      execSync(`pdftoppm -r 70 -png -f 1 -l 1 -singlefile "${path.join(prevDir, f)}" "${base}"`);
      const name = f.replace('.pdf', '').replace(/^\d+-/, '').replace(/-/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
      thumbs.push({ src: 'file://' + base + '.png', name });
    }
  }

  const browser = await chromium.launch();
  const page = await browser.newPage();
  const docs = [
    ['fresher-resume-pack', resumeHtml(thumbs), 'Fresher Resume Pack'],
    ['interview-question-bank', interviewHtml(), 'Interview Question Bank'],
  ];
  for (const [name, html, label] of docs) {
    const htmlPath = path.join(BUILD, name + '.html');
    fs.writeFileSync(htmlPath, html);
    await page.goto('file://' + htmlPath, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const out = path.join(ROOT, 'paid', name + '.pdf');
    await page.pdf({ path: out, format: 'A4', printBackground: true, displayHeaderFooter: true,
      headerTemplate: '<div></div>', footerTemplate: FOOTER(label), preferCSSPageSize: true });
    console.log(out);
  }

  const cp = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
  for (const c of COVERS) {
    const htmlPath = path.join(BUILD, 'cover-' + c.file + '.html');
    fs.writeFileSync(htmlPath, coverPng(c));
    await cp.goto('file://' + htmlPath, { waitUntil: 'networkidle' });
    await cp.evaluate(() => document.fonts.ready);
    const out = path.join(ROOT, 'covers', c.file + '.png');
    await cp.screenshot({ path: out });
    console.log(out);
  }
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
