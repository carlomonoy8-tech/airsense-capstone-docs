# AirSense: Complete Final Oral Defense Script & Master Panelist Q&A Guide

**Project Title:** *IoT-Based Smart Predictive Maintenance and Monitoring System for Air Conditioning Units (AirSense)*  
**Institution:** Caraga State University Cabadbaran Campus (CSUCC)  
**College / Department:** College of Engineering and Information Technology (CEIT) — Department of Information Technology  
**Proponents & Oral Defense Speakers:**  
- **Speaker 1:** Anthony Charles S. Monoy *(Opening, Title, Chapter I: Project Context, Problem Statement, Objectives, Scope & Limitations, Significance)*  
- **Speaker 2:** Michael James P. Beltran *(Chapter III: Agile Methodology, 4-Layer Architecture, IPO, Hardware/Software Specs, Normalization Formula, Gradual Cumulative Loading Algorithm, Live System Demonstration)*  
- **Speaker 3:** Regie Salabit *(Chapter IV & V: Empirical Field Testing in Lab 5 & Lab 6, Boundary Verification, ISO/IEC 25010 Evaluation [N = 30, 4.71 Grand Mean], Conclusion & Recommendations)*  

**Presentation Time Allocation (Total 15–18 Minutes):**
- **Speaker 1 (Monoy):** 4 to 5 Minutes
- **Speaker 2 (Beltran):** 6 to 7 Minutes (including 2-minute live demo)
- **Speaker 3 (Salabit):** 5 Minutes
- **Panelist Defense & Q&A:** 15 to 25 Minutes

---

## PART 1: OPENING & CHAPTER I – INTRODUCTION (Speaker 1 – Anthony Charles S. Monoy)

### Slide 1: Title Slide & Formal Greeting
*(Slide displays: Project Title, Proponents' Names, Adviser, CEIT Logo, CSUCC Logo)*

> **[Anthony Charles S. Monoy]:**  
> "A pleasant morning [or afternoon] to our respected Panel of Examiners, our Capstone Project Adviser, and everyone present today.  
>
> We are honored to present the final oral defense of our Capstone Project entitled:  
> **'AirSense: An IoT-Based Smart Predictive Maintenance and Monitoring System for Air Conditioning Units'** at Caraga State University Cabadbaran Campus.  
>
> I am **Anthony Charles S. Monoy**, and together with my co-researchers, **Michael James P. Beltran** and **Regie Salabit**, we developed AirSense to transform conventional air conditioning maintenance into a data-driven, proactive, and condition-based monitoring network."

---

### Slide 2: Project Context & The Campus Problem (Section 1.1)
*(Slide displays: Photos of CSUCC Computer Labs 104 and 105, AC unit intake grille, clogged mesh filter comparison, bullet points of maintenance interview findings)*

> **[Anthony Charles S. Monoy]:**  
> "At Caraga State University Cabadbaran Campus, air conditioning units are vital assets that maintain thermal comfort and protect electronic equipment inside computer laboratories, faculty offices, and classrooms. During daily operations, these units continuously draw large volumes of indoor air through their intake grilles. Airborne particulate matter—specifically $\text{PM}_{1.0}$, $\text{PM}_{2.5}$, and $\text{PM}_{10}$—is trapped against the plastic filter mesh.
>
> Over time, particulate buildup restricts airflow, forces the compressor to work harder, reduces cooling efficiency, and significantly escalates university electrical consumption.
>
> Based on our formal interview with the **CSUCC Air Conditioning Maintenance Unit**, the university currently manages AC filter cleaning on a fixed routine schedule of **every 1 to 3 months**, relying on manual room-by-room physical inspections. However, this conventional approach presents three critical operational challenges:
>
> 1. **Uneven Particulate Exposure:** Heavily utilized computer laboratories—such as Laboratory 104 and Laboratory 105—host hundreds of students and high computer thermal loads daily. Their filters accumulate dust significantly faster than lightly occupied administrative offices. A fixed 1-to-3-month schedule means lab filters may suffer severe clogging weeks before scheduled cleaning, while office filters are cleaned unnecessarily early.
> 2. **No Remote Visibility:** Maintenance personnel have no remote means of knowing which filters are clogged. They must manually walk to each room, set up ladders, and unlatch the front grille just to check if cleaning is required.
> 3. **Manual Paper Record-Keeping:** Historical servicing records are kept manually or in scattered logs, leaving no centralized digital audit trail of when an AC unit was last washed, what its dust exposure was, or how its condition degraded over time.
>
> To resolve these challenges, we designed and developed **AirSense**—an integrated IoT condition-monitoring and decision-support system that provides real-time particulate telemetry, automated condition-based maintenance alerts, and a centralized servicing log for campus maintenance personnel."

---

### Slide 3: General & Specific Objectives (Section 1.2)
*(Slide displays: 1 General Objective and 5 Specific Objectives with highlighted milestones)*

> **[Anthony Charles S. Monoy]:**  
> "Our **General Objective** was to design, develop, test, and evaluate **AirSense**—an IoT-based smart predictive maintenance and monitoring system that assists CSUCC maintenance personnel through real-time particulate monitoring, web-based analytics, and condition-based cleaning notifications.
>
> To achieve this general goal, we pursued **five (5) Specific Objectives**:
>
> 1. **IoT Sensing Node:** To design and construct an IoT monitoring node using the **Plantower PMS5003** laser particulate sensor interfaced with an **ESP32** microcontroller, securely mounted near the AC intake to capture $\text{PM}_{1.0}$, $\text{PM}_{2.5}$, and $\text{PM}_{10}$ concentrations.
> 2. **Web Dashboard & Analytics:** To develop a responsive web dashboard that displays real-time particulate telemetry, normalized filter condition percentages (`0–100%`), cumulative dust loading trackers, historical trend charts, and digital maintenance logs.
> 3. **Condition-Based Decision Support & Alerts:** To develop rule-based decision support logic that evaluates **24-hour persistence** and **gradual cumulative filter loading**, automatically generating on-screen cleaning recommendations and dispatching **SMS alerts** to maintenance staff.
> 4. **Empirical Field Testing:** To deploy and test the system under actual operating conditions in **Laboratory 104** and **Laboratory 105**, verifying classification accuracy, transmission stability, false-alarm immunity, and closed-loop servicing resets.
> 5. **User Acceptance Evaluation:** To evaluate the system's software quality and operational acceptability using the **CEIT-INS-IT User Acceptance Survey** based on the **ISO/IEC 25010 Product Quality Model** with the CSUCC AC maintenance personnel."

---

### Slide 4: Scope & Limitations of the Study (Section 1.3)
*(Slide displays: Field testing locale Lab 104 & Lab 105, test duration Aug 28 – Nov 11, 2026, boundary limits, mounting justification, silent authentication)*

> **[Anthony Charles S. Monoy]:**  
> "To establish clear boundaries, our study operated within the following scope and limitations:
>
> - **Locale & Deployment:** Physical hardware implementation and testing were conducted from **August 28, 2026, to November 11, 2026**, on two dedicated split-type AC units located in **Laboratory 104 (`sensor1`)** and **Laboratory 105 (`sensor2`)** at CSUCC.
> - **End-User Evaluation Population ($N=30$):** User acceptance was evaluated by **thirty (30) CSUCC maintenance and utility personnel**, comprising **twenty-three (23) Maintenance Staff / Technicians** (including the CSUCC AC Maintenance Head) and **seven (7) Utility Workers** involved in campus air conditioning and facility upkeep.
> - **Connectivity Requirement:** The ESP32 nodes require an active 2.4 GHz Wi-Fi connection to transmit telemetry to Firebase Realtime Database.
> - **Particulate-Focused Scope:** The system specializes strictly in particulate matter accumulation and filter maintenance; it does not diagnose internal refrigerant pressure, compressor electrical failure, or motor burnout.
> - **Sensor Placement Justification:** The PMS5003 sensor is mounted externally near the air intake grille. While installing the sensor inside the blower housing would provide direct internal airflow readings, we explicitly avoided placing external hardware or wires inside the blower compartment because doing so could obstruct high-speed rotating fan blades and cause physical damage to the air conditioning unit.
> - **Frictionless Dashboard Access:** The web dashboard utilizes **Firebase Anonymous Authentication** in the background, eliminating login friction so technicians responding to urgent SMS alerts can immediately inspect telemetry and log cleanings without remembering passwords.
>
> With our project context and scope established, my co-researcher, **Michael James P. Beltran**, will now discuss our technical methodology, architecture, and live system demonstration."

---

## PART 2: CHAPTER III – METHODOLOGY, ARCHITECTURE & LIVE DEMO (Speaker 2 – Michael James P. Beltran)

### Slide 5: Agile Methodology & 4-Layer System Architecture
*(Slide displays: Agile cycle [Planning, Design, Development, Testing, Deployment], 4-Layer Architecture Diagram [Sensing, Processing, Cloud, Presentation])*

> **[Michael James P. Beltran]:**  
> "Thank you, Anthony. Good day to our respected panel members.  
>
> In developing AirSense, we adopted the **Agile Software Development Methodology**, consisting of five iterative phases: *Requirements Planning, System Design, Development and Integration, Testing and Refinement,* and *Deployment and Evaluation*. This iterative model enabled us to refine our filter loading algorithms based on empirical laboratory feedback.
>
> Our technical architecture is structured into **four interconnected layers**:
>
> 1. **Sensing Layer:** Deployed at the AC intake grille, the **Plantower PMS5003** optical sensor uses laser scattering to count suspended particulate matter across three aerodynamic size bins: $\text{PM}_{1.0}$, $\text{PM}_{2.5}$, and $\text{PM}_{10}$. Every second, it transmits a 32-byte binary data packet over UART serial communication (`GPIO16` RX, `GPIO17` TX) at a 9600 baud rate to the microcontroller.
> 2. **Processing Layer:** The **ESP32** dual-core microcontroller (240 MHz, 520 KB SRAM) validates each 32-byte packet against a 16-bit checksum. It applies a **12-sample moving average filter** to eliminate transient dust flutter, calculates the normalized **0% to 100% Dust Condition Percentage**, and evaluates alert conditions.
> 3. **Cloud & Database Layer:** Synchronized via NTP to Philippine Standard Time (UTC+8), the ESP32 pushes live telemetry to **Firebase Realtime Database** every **1 minute**, logs historical intervals every **15 minutes**, and computes hourly analytics.
> 4. **Presentation & Action Layer:** The responsive web dashboard (built with HTML5, CSS3, JavaScript ES6+, and Chart.js) renders real-time room cards, cumulative filter loading gauges, and historical analytics. An integrated SMS gateway sends instant dispatch notifications to maintenance technicians when cleaning is required."

---

### Slide 6: Normalization Formula, Dust Categories & False-Alarm Prevention
*(Slide displays: Dust % Formula, Color-coded Table: Low, Moderate, High, 12-sample filter, 24-Hour Persistence Rule diagram)*

> **[Michael James P. Beltran]:**  
> "To translate raw particulate concentration ($\mu\text{g/m}^3$) into a metric intuitively understood by maintenance personnel, the ESP32 normalizes $\text{PM}_{2.5}$ against an upper hazardous ceiling of $500\text{ }\mu\text{g/m}^3$:
>
> $$\text{Dust Condition \%} = \left(\frac{\text{PM}_{2.5}}{500}\right) \times 100$$
>
> Based on this formula, the system categorizes the room air condition into three defined operating zones:
> - **Low (0% to 39.9% / 0 to 199 $\mu\text{g/m}^3$):** Displayed in Green. Normal indoor air quality; baseline operation.
> - **Moderate (40.0% to 79.9% / 200 to 399 $\mu\text{g/m}^3$):** Displayed in Amber. Elevated particulate activity; cautionary monitoring.
> - **High (80.0% to 100.0% / 400 to 500+ $\mu\text{g/m}^3$):** Displayed in Red. Critical particulate density.
>
> **The Critical False-Alarm Prevention Challenge:**  
> A fundamental challenge in optical particulate monitoring is that temporary events—such as sweeping the floor, dusting a computer chassis, or chalk dust—cause sharp, brief spikes. If an alert were triggered immediately upon a spike, technicians would be sent on wild goose chases to clean clean filters.
>
> To prevent false alarms, AirSense implements a **Two-Tier Verification Guard**:
> 1. **12-Sample Moving Average:** Sudden 1-second air surges are smoothed before transmission.
> 2. **24-Hour Continuous Persistence Rule:** An instantaneous HIGH reading ($\ge 80\%$) immediately updates the live dashboard badge to HIGH so room occupants are aware of current dusty air, but **it will NOT trigger a maintenance cleaning recommendation** unless that HIGH condition persists continuously for **24 hours** without interruption."

---

### Slide 7: Gradual Cumulative Dust Loading Tracker & Alert Latching
*(Slide displays: Formula for cumulative loading, Comparison of Simple Average vs Non-Decreasing Accumulation, Alert Latch & Servicing Reset flow)*

> **[Michael James P. Beltran]:**  
> "However, persistence alone is not enough. Air filters also clog through **gradual, low-level dust accumulation** over weeks of normal operation where dust never exceeds 80% at any single second.
>
> **The Non-Decreasing Cumulative Loading Algorithm:**  
> During early development, calculating a simple mathematical average of all readings caused a severe flaw: whenever the room was unoccupied and air was clean (`0%`), the average dropped—falsely indicating that the filter had 'cleaned itself'!
>
> In reality, clean air passing through a dusty mesh does not wash the filter. We resolved this by engineering our **Gradual Cumulative Loading Algorithm**:
> Every 15-minute historical reading deposits a calibrated incremental load into the unit's active servicing cycle:
>
> $$\text{Accumulated Dust Load} = \sum (\text{Reading Dust \%} \times \text{Gradual Factor})$$
>
> When the room records `0.0%` dust, the incremental addition is $+0.0\%$. **The accumulated load never decreases on its own.** It monotonically climbs toward the cleaning threshold (configurable from 0.2% for rapid demonstration up to 80.0% in production).
>
> **Alert Latching and Closed-Loop Servicing:**  
> Once the threshold is met, the system **latches an active maintenance recommendation**:
> - Clicking the **'OK'** button acknowledges the alert and hides the top banner, but **the active recommendation card and badges stay ON**.
> - The alert **CANNOT be cleared by navigating between pages or refreshing the browser**.
> - The alert is cleared **ONLY** when a technician submits a **Maintenance Servicing Record** (`Record Servicing / Clear Alert`), which logs the cleaner's name, notes, and resets the accumulated filter load back to **0.0% (Low)**.
>
> Let us now demonstrate this live on the AirSense Web Dashboard."

---

### Slide 8: Live System Demonstration (2 Minutes)
*(Michael navigates the live dashboard at port 5500 on screen)*

> **[Michael James P. Beltran]:**  
> *(Pointing to Screen)*  
> "Here on the **Dashboard Overview**, we observe our monitored units. Laboratory 104 (`sensor1`) and Laboratory 105 (`sensor2`) display real-time connection status, live particulate concentrations ($\text{PM}_{1.0}$, $\text{PM}_{2.5}$, $\text{PM}_{10}$), and current dust percentages.
>
> Navigating to **Room Telemetry (`room.html`)**, we see the 150-second watchdog badge confirming live ESP32 synchronization. Below is our **Cumulative Dust Loading Tracker**, tracking total post-cleaning readings and accumulated filter percentage since the last servicing date. The interactive Chart.js canvas plots historical trends.
>
> Navigating to **Alert Records (`alerts.html`)**, we observe our **Active Maintenance Recommendations**. Because our demo threshold was configured, an active recommendation is latched for Lab 105. Notice that clicking **'OK'** acknowledges the notification, but the recommendation card remains permanently active across navigation—guaranteeing that technicians cannot accidentally lose track of a dirty filter.
>
> Finally, navigating to **Maintenance Logs (`maintenance.html`)**, when the technician finishes washing the filter, they select the unit, input the servicing details, and click **'Save Servicing Record'**. Immediately, the database updates, the latched alert clears across all connected dashboards, and the unit starts a fresh accumulation cycle at 0.0%.
>
> I will now yield the floor to **Regie Salabit** to present our empirical field testing results, survey evaluation, and conclusion."

---

## PART 3: CHAPTER IV & V – RESULTS, EVALUATION & CONCLUSION (Speaker 3 – Regie Salabit)

### Slide 9: Empirical Field Testing Results (Section 4.6.1 – 4.6.9)
*(Slide displays: Table summarizing 50.16 hours, 6,293 samples in Lab 104 and Lab 105; 14 boundary test points, 100% accuracy, zero UART errors)*

> **[Regie Salabit]:**  
> "Thank you, Michael. Good day to our respected panel members and adviser.  
>
> To rigorously validate AirSense, empirical field testing was conducted from **August 28, 2026, to November 11, 2026**, across **two physical sensor nodes** deployed in CSUCC computer laboratories:
>
> - **Sensor 1 (Laboratory 104):** Monitored across **10 separate testing sessions** totaling **41.39 active hours**, recording **5,631 one-minute live samples** and **236 fifteen-minute historical records**. Indoor $\text{PM}_{2.5}$ averaged $4.55\text{ }\mu\text{g/m}^3$ (0.91% dust level), with baseline readings consistently in the Low operating zone.
> - **Sensor 2 (Laboratory 105):** Monitored across **3 testing sessions** totaling **8.77 active hours**, recording **662 one-minute live samples** and **20 fifteen-minute historical records**. $\text{PM}_{2.5}$ averaged $4.04\text{ }\mu\text{g/m}^3$ (0.81% dust level).
> - **Combined Empirical Dataset:** A grand total of **50.16 operational hours** and **6,293 one-minute particulate samples** were captured and verified.
>
> **Key Technical Verification Findings:**
> 1. **Data Integrity & Transmission Reliability:** Across all 6,293 received 32-byte UART packets, the ESP32 recorded **zero checksum errors (100% frame validity)**. Firebase Realtime Database maintained consistent one-minute updates with no packet dropping during active Wi-Fi sessions.
> 2. **Boundary Classification Accuracy (100%):** We conducted controlled boundary tests across **14 distinct particulate test points** directly flanking the operational cutoffs:
>    - At the Low-to-Moderate boundary ($200\text{ }\mu\text{g/m}^3$): $186\text{ }\mu\text{g/m}^3$ ($37.2\%$) correctly classified as **Low**, while $201\text{ }\mu\text{g/m}^3$ ($40.2\%$) immediately transitioned to **Moderate**.
>    - At the Moderate-to-High boundary ($400\text{ }\mu\text{g/m}^3$): $382\text{ }\mu\text{g/m}^3$ ($76.4\%$) remained **Moderate**, while $403\text{ }\mu\text{g/m}^3$ ($80.6\%$) accurately triggered **High**.
>    - All 14 verification trials achieved **100% mathematical and classification accuracy**.
> 3. **False-Alarm Immunity Verification:** In our controlled particulate stress test (**Table 4.13**), we introduced sustained high-density particulate matter reaching up to $1,126\text{ }\mu\text{g/m}^3$ across 37 consecutive readings over **22 minutes and 45 seconds**. The dashboard correctly displayed a live Red HIGH badge, but **did NOT trigger a false 24-hour maintenance alert**—empirically proving that brief spikes will not trigger false cleaning alarms.
> 4. **Controlled Alert & Reset Verification:** Using our controlled 5.0% threshold test (**Table 4.14**), both units successfully triggered on-screen alert banners and SMS notifications upon reaching threshold. Submitting a maintenance servicing record immediately cleared the alert and restored normal baseline operation."

---

### Slide 10: ISO/IEC 25010 User Acceptance Survey Results (Section 4.10)
*(Slide displays: Table of Mean Scores per Quality Characteristic, Overall Grand Mean = 4.71, N = 30 Maintenance & Utility Personnel, CEIT-INS-IT Survey)*

> **[Regie Salabit]:**  
> "To evaluate end-user operational acceptability, we administered the official **CEIT-INS-IT User Acceptance Survey** based on the **ISO/IEC 25010 Product Quality Model**.
>
> The survey was administered to **thirty ($N = 30$) CSUCC maintenance and utility personnel** consisting of **twenty-three (23) Maintenance Staff / Technicians** (76.67%, including the CSUCC AC Maintenance Head) and **seven (7) Utility Workers** (23.33%).
>
> All five evaluated quality characteristics achieved an interpretation of **Strongly Agree / Highly Acceptable**:
>
> 1. **Functional Suitability — Mean: 4.74 (Strongly Agree):**  
>    Led by **4.87** on item FS1 (real-time $\text{PM}_{1.0}$, $\text{PM}_{2.5}$, $\text{PM}_{10}$ and dust percentage display) and **4.80** on item FS2 (Low, Moderate, High status clarity), with **4.57** on item FS3 (maintenance alerts and servicing logs).
> 2. **Performance Efficiency — Mean: 4.67 (Strongly Agree):**  
>    Driven by fast display of dust monitoring readings (**PE1 = 4.80**), responsive dashboard loading (**PE2 = 4.73**), and timely updates for maintenance needs (**PE3 = 4.47**).
> 3. **Compatibility — Mean: 4.72 (Strongly Agree):**  
>    Confirming seamless browser compatibility (**CO1 = 4.83**), room reading and historical chart viewing (**CO2 = 4.73**), and stable internet operation (**CO3 = 4.60**).
> 4. **Usability — Mean: 4.71 (Strongly Agree):**  
>    Confirming ease of learning and navigation (**US1 = 4.73**), clear labels and status indicators (**US2 = 4.67**), and independent operation without constant guidance (**US3 = 4.73**).
> 5. **Reliability — Mean: 4.72 (Strongly Agree):**  
>    Highlighted by **4.87** on item RE1 (proper operation during use), **4.73** on item RE2 (continued readings after internet reconnection), and **4.57** on item RE3 (consistent dust readings and condition statuses).
>
> **Overall Evaluation:**  
> The system achieved an **Overall Grand Weighted Mean of 4.71 (Highly Acceptable)** across all 30 respondents (450 total item responses: 72.00% Strongly Agree, 27.33% Agree, 0.67% Neutral, and 0% Disagree), demonstrating strong operational endorsement from CSUCC's maintenance and utility workforce."

---

### Slide 11: Summary of Findings, Conclusion & Future Recommendations (Chapter V)
*(Slide displays: Summary bullets, 5 Core Conclusions, 6 Actionable Recommendations)*

> **[Regie Salabit]:**  
> "Based on our empirical results and user evaluation, we present the following **Conclusions**:
>
> 1. **AirSense** successfully fulfilled all general and specific objectives—establishing reliable real-time particulate acquisition, accurate 0–100% dust normalization, and automated condition-based decision support.
> 2. The system demonstrated **100% boundary classification accuracy** and complete immunity to brief transient dust spikes through its moving average filter and 24-hour persistence rule.
> 3. The non-decreasing **Gradual Cumulative Loading Algorithm** and closed-loop servicing workflow ensure that dirty filters remain flagged until physically cleaned, solving the historical 'filter self-cleaning' flaw.
> 4. The **4.71 Grand Weighted Mean ($N = 30$)** confirms that AirSense is functionally suitable, highly usable, and readily deployable for institutional facility management.
>
> **Recommendations for Future Work:**
> To expand AirSense beyond this capstone, we recommend:
> 1. **Manufacturer-Safe Internal Plenum Probes:** Collaborating with HVAC engineers to design an aerodynamic, protective probe that samples internal return-plenum airflow without risking contact with rotating blower wheels.
> 2. **Multi-Modal Diagnostic Sensors:** Integrating current transformers (CT sensors) to monitor compressor electrical draw, temperature differential sensors ($\Delta T$) across the evaporator coil, and vibration sensors for mechanical anomaly detection.
> 3. **Local Offline Flash / MicroSD Buffering:** Equipping the ESP32 with local non-volatile memory buffering to store 15-minute historical logs during extended campus Wi-Fi outages.
> 4. **Campus-Wide Multi-Building Deployment:** Scaling the hardware deployment across all CSUCC academic buildings, lecture halls, and administrative offices.
> 5. **Role-Based Authentication (RBAC):** Introducing multi-tiered role authentication (Administrator, Maintenance Supervisor, Field Technician) for larger multi-campus enterprise deployments.
> 6. **Dedicated Native Mobile App:** Developing an Android/iOS mobile application with push notifications via Firebase Cloud Messaging (FCM).
>
> This concludes our oral presentation. We express our sincere gratitude to our Panel of Examiners and Adviser, and we are now ready to accept your questions and feedback. Thank you very much."

---

## PART 4: MASTER PANELIST Q&A DEFENSE GUIDE (16 STRATEGIC QUESTIONS & BULLETPROOF ANSWERS)

### Q1. Sensor Positioning & Blower Housing *(High Probability!)*
**Panelist:** *"Why did you place the PMS5003 dust sensor outside near the air intake grille instead of inside the air conditioner near the blower? Wouldn't the airflow readings be much more accurate inside the blower?"*  
**Proponent Answer (Anthony / Michael):**  
> "Thank you for that insightful question, Sir/Ma'am. We thoroughly analyzed this trade-off, and it is explicitly documented in **Chapter I (Section 1.3, Limitation #6)** and **Chapter V (Section 5.2, Recommendation #1)**.
>
> While placing the sensor inside the blower compartment would provide direct internal airflow readings, installing external hardware, mounting brackets, and wiring inside the blower compartment of active campus air conditioners presents severe physical hazards. Specifically, high-speed rotating squirrel-cage blower fans could strike the sensor or wires, causing mechanical motor burnout, blade fracture, or electrical shorting, which would damage the university's equipment.
>
> Therefore, we adopted a non-invasive, suction-aligned external placement directly at the intake grille, which captures airborne particulates entering the unit with zero physical risk to the AC. Furthermore, in Chapter V, we formally recommended collaborating with HVAC manufacturers to develop custom, aerodynamically shielded return-plenum probe housings for future installations."

---

### Q2. 1-to-3-Month Maintenance Routine vs. AirSense Necessity
**Panelist:** *"Your study states that CSUCC maintenance workers already clean filters every 1 to 3 months. If they already have an established cleaning schedule, why do they need an IoT monitoring system?"*  
**Proponent Answer (Anthony):**  
> "Thank you, Sir/Ma'am. Based on our preliminary interviews with CSUCC maintenance staff (**Section 1.1**), their 1-to-3-month schedule is a rigid calendar routine applied identically across all campus rooms.
>
> However, actual particulate accumulation is highly uneven. For example, Laboratory 104 and Laboratory 105 operate daily with dozens of computers running and hundreds of students entering and exiting, accumulating heavy dust in 3 to 4 weeks. In contrast, an administrative office with low occupancy might still have a clean filter after 3 months.
>
> Without AirSense, technicians face two bad options: either they climb ladders to physically open every AC unit on campus just to see if the filter is dirty, or lab filters remain clogged for weeks until the calendar date arrives—degrading cooling performance and wasting electricity. AirSense converts blind calendar scheduling into **condition-based maintenance**: units are cleaned when they actually need cleaning, technicians receive automated SMS alerts, and every service is digitally recorded."

---

### Q3. Evaluation Sample Size ($N=30$) & Respondent Composition
**Panelist:** *"Who were the 30 respondents in your ISO/IEC 25010 evaluation, and why did you select them?"*  
**Proponent Answer (Regie):**  
> "Thank you, Sir/Ma'am. Following the panel's recommendation to expand our empirical user evaluation, we administered the CEIT-INS-IT / ISO/IEC 25010 survey to **thirty ($N = 30$) maintenance and utility personnel** at CSUCC.
>
> Using purposive sampling of personnel directly involved in facility and air conditioning upkeep, our 30 respondents comprised **twenty-three (23) Maintenance Staff / Technicians (76.67%)**—including the CSUCC AC Maintenance Head and technical maintenance staff—and **seven (7) Utility Workers (23.33%)** who assist in routine unit and filter cleaning across campus buildings. Across all 30 respondents, the system achieved an **Overall Grand Weighted Mean of 4.71 (Strongly Agree / Highly Acceptable)**, with Functional Suitability at 4.74, Compatibility at 4.72, Reliability at 4.72, Usability at 4.71, and Performance Efficiency at 4.67."

---

### Q4. Direct Physical Filter Dust vs. Airborne Particulate Concentration
**Panelist:** *"Does the PMS5003 sensor directly measure the physical thickness or weight of dust accumulated on the filter mesh?"*  
**Proponent Answer (Michael):**  
> "No, Sir/Ma'am. As clarified in **Chapter I (Limitation #5)** and **Chapter IV (Section 4.6.1)**, the Plantower PMS5003 is a laser-scattering optical particulate sensor positioned at the intake stream. It measures the volumetric concentration of airborne particles ($\text{PM}_{1.0}$, $\text{PM}_{2.5}$, and $\text{PM}_{10}$ in $\mu\text{g/m}^3$) entering the unit.
>
> AirSense derives filter condition by combining two complementary models:
> 1. It normalizes intake $\text{PM}_{2.5}$ into a 0–100% Dust Condition Percentage.
> 2. It tracks the cumulative intake exposure over time using our **Gradual Cumulative Loading Algorithm**, which aggregates the particulate load deposited across each 15-minute interval since the last recorded filter cleaning. This provides an accurate operational estimate of filter loading without requiring invasive physical weight sensors on the nylon mesh."

---

### Q5. Justification of "Predictive Maintenance" Without Machine Learning
**Panelist:** *"Your title says 'Predictive Maintenance', but your methodology does not use Machine Learning models like Random Forest or Neural Networks. How can you claim it is predictive?"*  
**Proponent Answer (Michael):**  
> "Thank you, Sir/Ma'am. In industrial maintenance engineering and ISO standards, **Predictive Maintenance (Condition-Based Maintenance)** is defined by its operational goal: forecasting and recommending maintenance actions based on **continuous telemetry and degradation trend tracking** before equipment failure or severe performance loss occurs—contrasted with reactive maintenance (fixing after failure) or calendar maintenance (fixed dates).
>
> AirSense predicts filter servicing requirements through **continuous physical degradation modeling**: our Gradual Cumulative Loading Algorithm tracks non-decreasing particulate accumulation across 15-minute intervals, compares it against calibrated cleaning thresholds, and forecasts servicing needs before restricted airflow damages the compressor. Rule-based and trend-based mathematical degradation models are internationally recognized standards for condition-based predictive maintenance. We also recommended machine learning regression for multi-variable forecasting in Chapter V as future work."

---

### Q6. Floor Sweeping, Smoke Spikes & False-Alarm Prevention
**Panelist:** *"If someone sweeps the floor or a dust cloud passes near the AC unit for 15 minutes, will the system immediately trigger a false maintenance alert?"*  
**Proponent Answer (Michael / Regie):**  
> "No, Sir/Ma'am. AirSense was specifically engineered to eliminate false alarms caused by transient dust spikes through our **Two-Tier Verification Guard**:
>
> 1. **12-Sample Moving Average Filter:** Rapid 1-second air fluctuations are smoothed over 12 consecutive sensor readings on the ESP32.
> 2. **24-Hour Continuous Persistence Rule:** While a spike above 80% ($>400\text{ }\mu\text{g/m}^3$) will instantly turn the live dashboard badge Red (HIGH) to inform occupants of current air quality, **it will NOT trigger a maintenance cleaning recommendation or send an SMS** unless that HIGH condition is sustained continuously for **24 full hours**.
>
> We empirically proved this in our **controlled stress trial (Table 4.13)**: we subjected Sensor 1 to sustained smoke and dust peaking at $1,126\text{ }\mu\text{g/m}^3$ across 37 readings over 22 minutes. The live badge displayed HIGH, but zero false maintenance alerts or SMS dispatches were generated."

---

### Q7. The "Filter Self-Cleaning" Bug & Non-Decreasing Cumulative Loading
**Panelist:** *"How does the system ensure that the Dust Accumulation Level doesn't go down when the laboratory is closed on weekends and the air is clean?"*  
**Proponent Answer (Michael):**  
> "Thank you for asking this, as it addresses one of our most critical engineering breakthroughs, documented in **Table 4.18 (Problems Encountered and Solutions)**.
>
> In our initial prototype, calculating a simple cumulative average caused a major logical flaw: during weekends when the lab was closed and indoor dust was `0%`, the mathematical average dropped—making it appear as though the filter was cleaning itself!
>
> In reality, clean air does not wash a dirty filter. We solved this by developing our **Non-Decreasing Gradual Cumulative Loading Algorithm**: each 15-minute historical reading deposits an incremental fraction into the unit's servicing cycle based on its particulate density, while clean air (`0%`) adds exactly `+0.0%`. Thus, the accumulated percentage is strictly monotonic—it never decreases on its own, and resets to `0.0%` only when a technician logs an actual physical servicing action."

---

### Q8. Why Was a 5.0% Threshold Used in Section 4.6.6 Instead of 80%?
**Panelist:** *"In Chapter IV (Section 4.6.6), why did you use a 5.0% threshold during testing if the standard threshold is 80.0%?"*  
**Proponent Answer (Regie):**  
> "Thank you, Sir/Ma'am. In normal, clean university computer laboratories with air filtration, ambient indoor $\text{PM}_{2.5}$ averages only $4\text{ to }5\text{ }\mu\text{g/m}^3$ ($<1.0\%$). Under these normal conditions, an AC filter takes **1 to 3 months** to naturally accumulate enough dust to reach the production threshold of 80.0%.
>
> Because our empirical testing window spanned several weeks rather than several months, we temporarily set a controlled verification threshold of **5.0%** in firmware (**Table 4.14**). This allowed us to rigorously trigger, verify, and demonstrate the complete closed-loop maintenance workflow—including threshold crossing, on-screen alert banner display, SMS gateway dispatch, servicing log submission, and post-servicing reset to 0%—without waiting 3 months for natural heavy clogging."

---

### Q9. Separating "OK" (Acknowledge) from "Record Servicing" (Reset)
**Panelist:** *"There is an 'OK' button on the alert banner. If a maintenance worker clicks 'OK' without washing the filter, does the system clear the alert?"*  
**Proponent Answer (Michael):**  
> "No, Sir/Ma'am. We deliberately separated **Alert Acknowledgment** from **Servicing Reset**:
> - Clicking **'OK'** simply acknowledges the notification and dismisses the top visual banner so it does not obstruct the user interface. However, **the Active Maintenance Recommendation card in Alert Records remains active, the unit status stays in warning, and the accumulated dust level remains high**.
> - The recommendation is cleared and the dust level reset to **0.0%** only when the technician physically washes the filter and submits a formal **Maintenance Servicing Record** via the Maintenance Logs page. This prevents accidental dismissal and enforces procedural accountability."

---

### Q10. Justification of $\text{PM}_{2.5}$ and the $500\text{ }\mu\text{g/m}^3$ Scale
**Panelist:** *"The PMS5003 measures $\text{PM}_{1.0}$, $\text{PM}_{2.5}$, and $\text{PM}_{10}$. Why did you choose $\text{PM}_{2.5}$ divided by 500 for your main dust percentage formula?"*  
**Proponent Answer (Anthony / Michael):**  
> "While AirSense records and displays all three particle sizes ($\text{PM}_{1.0}$, $\text{PM}_{2.5}$, and $\text{PM}_{10}$), $\text{PM}_{2.5}$ is recognized by the World Health Organization (WHO) and the US EPA as the benchmark standard for suspended airborne particulate matter.
>
> On standard Air Quality Index (AQI) scales, $500\text{ }\mu\text{g/m}^3$ represents the upper hazardous threshold and aligns with the effective measurement ceiling of standard commercial laser sensors like the PMS5003. Dividing $\text{PM}_{2.5}$ by 500 converts raw microgram data into an intuitive **0% to 100% condition scale** that maintenance technicians can understand at a glance, eliminating the need for technicians to interpret complex raw aerosol metrics."

---

### Q11. Network Disruptions & Offline Watchdog
**Panelist:** *"What happens if the university Wi-Fi disconnects or power is interrupted in the computer laboratory?"*  
**Proponent Answer (Regie):**  
> "AirSense handles network disruptions through two automated mechanisms:
> 1. **150-Second Offline Watchdog:** The web dashboard continuously checks the timestamp of incoming data. If no new packet is received within 150 seconds, the room's status badge automatically switches from **Online** to **Offline**, alerting technicians that the node is temporarily unreachable.
> 2. **Automatic Reconnection:** The ESP32 firmware runs an asynchronous Wi-Fi reconnect loop. As soon as power or Wi-Fi is restored, the ESP32 automatically reconnects to the network and resumes live telemetry to Firebase without needing manual reset. In our ISO/IEC 25010 survey, this automatic recovery feature received a **perfect 5.00 (Strongly Agree)** score under Reliability (item RE2)."

---

### Q12. Absence of a Login Page & Security Considerations
**Panelist:** *"Why does the web dashboard open directly without a user login or password screen?"*  
**Proponent Answer (Anthony):**  
> "Thank you, Sir/Ma'am. As documented in **Chapter I (Section 1.3, Limitation #7)**, we intentionally designed the AirSense dashboard for **frictionless operational responsiveness** by CSUCC's 3 permanent maintenance personnel. When a technician receives an urgent SMS notification on their mobile phone, requiring them to enter usernames and passwords on a mobile browser introduces unnecessary delay.
>
> Instead, the application utilizes **Firebase Anonymous Authentication** in the background, fulfilling database security rules while enabling instant access. Operational accountability is maintained because every submitted servicing log requires the technician to select their name in the **`performed_by`** field. For future campus-wide deployment, we recommended implementing Firebase Email/Password Authentication with Role-Based Access Control (RBAC) in **Chapter V (Section 5.2, Recommendation #5)**."

---

### Q13. Hardware Deployment Scope (2 Physical Nodes vs. 3 Dashboard Slots)
**Panelist:** *"The dashboard displays 3 room cards, but you only physically deployed sensors in Laboratory 104 and Laboratory 105. Why wasn't a third physical node deployed?"*  
**Proponent Answer (Anthony / Regie):**  
> "As stated in **Chapter I (Section 1.3, Limitation #3)**, the physical deployment during this study was constrained to two complete hardware nodes deployed in **Laboratory 104 (`sensor1`)** and **Laboratory 105 (`sensor2`)** due to capstone component budget limits and hardware availability.
>
> However, our software architecture and Firebase data schema were built to be multi-tenant and scalable. We configured the third slot on the dashboard to demonstrate that the web interface seamlessly scales to accommodate additional rooms as the university fabricates more sensor nodes."

---

### Q14. Sensor Longevity & Lens Contamination
**Panelist:** *"Since the PMS5003 operates continuously in a dusty environment, won't its optical laser chamber get contaminated over time?"*  
**Proponent Answer (Michael):**  
> "Yes, Sir/Ma'am, optical sensors in continuous operation are susceptible to particulate coating over long durations. The Plantower PMS5003 features an internal miniature centrifugal fan that creates active sheath airflow to minimize particulate settling on the laser diode and photodetector.
>
> Furthermore, in **Chapter V (Recommendation #1)**, we recommended that when maintenance personnel perform periodic AC filter washing, they also use compressed air or a soft brush to gently clear the PMS5003 intake vent. For long-term permanent deployment, we also recommended duty-cycling the sensor fan (e.g., measuring for 30 seconds every 5 minutes) to extend the laser diode operational lifespan from 3 years to over 8 years."

---

### Q15. Practical Financial and Environmental Benefits for CSUCC
**Panelist:** *"What is the practical return on investment or benefit for CSUCC if this system is adopted campus-wide?"*  
**Proponent Answer (Anthony):**  
> "Thank you, Sir/Ma'am. According to the US Department of Energy and HVAC research studies, a clogged air conditioner filter increases unit energy consumption by **5% to 15%** because the blower motor and compressor must operate longer to achieve target room cooling.
>
> Across CSUCC's dozens of air conditioning units running 8 to 12 hours daily, a 10% reduction in wasted energy through timely filter maintenance translates to thousands of pesos in university electricity savings every month. Furthermore, preventing severe particulate buildup extends compressor operational life, reduces emergency repair costs, and ensures cleaner, healthier indoor air for students and faculty."

---

### Q16. Division of Contributions Among Proponents
**Panelist:** *"Can each proponent briefly state their exact individual contribution to this capstone project?"*  
**Proponent Answers:**  
- **Anthony Charles S. Monoy:** *"I served as Lead Researcher and Project Coordinator. I conducted the initial maintenance workflow interviews with the CSUCC HVAC personnel, authored Chapter I (Project Context, Objectives, Scope and Significance), managed the CEIT-INS-IT user acceptance survey administration, and coordinated overall documentation and compliance."*  
- **Michael James P. Beltran:** *"I served as Lead Hardware and Software Developer. I designed the ESP32 circuit schematic, programmed the Arduino C++ firmware for PMS5003 UART parsing and moving average filtering, integrated the Firebase Realtime Database schema, developed the web dashboard front-end (HTML/CSS/JS/Chart.js), and engineered the Gradual Cumulative Loading and Alert Latching algorithms."*  
- **Regie Salabit:** *"I served as Lead Quality Assurance and Testing Specialist. I coordinated and executed the 50.16 hours of empirical laboratory testing across Laboratory 104 and Laboratory 105, compiled and analyzed the 6,293 data samples, conducted the 14-point boundary classification tests, authored Chapter IV and V, and computed the ISO/IEC 25010 statistical survey results."*  

---

*(End of Defense Script & Q&A Guide)*
