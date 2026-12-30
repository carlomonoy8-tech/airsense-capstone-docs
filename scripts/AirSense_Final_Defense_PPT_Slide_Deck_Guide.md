# AirSense: Complete 57-Slide Defense Presentation Guide & Transcript

**Project Title:** *IoT-Based Smart Predictive Maintenance and Monitoring System for Air Conditioning Units (AirSense)*  
**Institution:** Caraga State University Cabadbaran Campus (CSUCC)  
**Degree Program:** Bachelor of Science in Information Technology (BSIT) — CEIT Department of IT  
**Proponents:**  
- **Michael James P. Beltran** *(Lead Embedded Firmware & Circuit Design)*  
- **Anthony Charles S. Monoy** *(Lead Project Coordination & Cloud Architecture)*  
- **Regie Salabit** *(Lead Quality Assurance, Testing & Statistical Analysis)*  
**Adviser:** Junell T. Bojocan, MIT  
**Event:** BSIT Final Oral Examination / Final Hearing / November 2026 / Computer Laboratory  
**PowerPoint File:** [AirSense_Final_Defense_Presentation.pptx](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/AirSense_Final_Defense_Presentation.pptx)  

---

## SECTION 1: CORE DEFENSE PRESENTATION (Slides 1 to 12)
*Allocated Time: 15–18 Minutes total (Monoy: 4 mins | Beltran: 6 mins + demo | Salabit: 5 mins)*

### Slide 1: Title Slide
- **Header:** `Junell T. Bojocan, MIT (Adviser)`
- **Main Title:** `AirSense: An IoT-Based Smart Predictive Maintenance and Monitoring System for Air Conditioning Units`
- **Proponents:** `Michael James P. Beltran | Anthony Charles S. Monoy | Regie Salabit`
- **Footer:** `BSIT / Final Hearing / November 2026 / Computer Laboratory`
- **Speaker:** Anthony Charles S. Monoy

### Slide 2: Project Context and Problem
- **Existing Practice:** The Caraga State University Cabadbaran Campus relies on a routine filter cleaning schedule of every 1 to 3 months alongside manual room-by-room physical inspections for campus air conditioning units.
- **Problems Identified:**
  1. *Uneven particulate exposure:* High-traffic laboratories (Lab 5 & Lab 6) accumulate dust much faster than offices.
  2. *Repeated physical checks:* Personnel must climb ladders and unlatch units manually to inspect filter cleanliness.
  3. *No real-time visibility:* Overdue maintenance is noticed only after airflow drops or complaints arise.
  4. *Airflow restriction & energy waste:* Clogged filters restrict airflow, reduce cooling efficiency, and increase electrical waste.
- **Project Response:** Develop AirSense—an integrated IoT condition-based monitoring and decision-support system that combines PMS5003 laser particulate sensors, ESP32 microcontrollers, and a web analytics platform.
- **Speaker:** Anthony Charles S. Monoy

### Slide 3: Project Objectives
- **General Objectives:** Develop AirSense to assist CSUCC maintenance personnel through real-time particulate monitoring, web-based analytics, and condition-based cleaning notifications.
- **Specific Objectives Matrix:**
  | Specific Objective | Focus |
  | :--- | :--- |
  | **O1 — IoT Sensing Node** | Interface Plantower PMS5003 laser sensor with ESP32 to monitor PM1.0, PM2.5, and PM10 near AC intake in real time. |
  | **O2 — Web Dashboard & Analytics** | Develop a responsive web dashboard displaying real-time dust status, normalized condition (0–100%), and trend charts. |
  | **O3 — Condition-Based Alerts & SMS** | Identify High dust conditions and dispatch automated cleaning recommendations and SMS alerts based on persistence criteria. |
  | **O4 — Field Testing & Verification** | Verify sensing accuracy, classification consistency, and cloud transmission under actual laboratory operating conditions. |
  | **O5 — System Evaluation** | Assess software product quality and usability using the CEIT-INS-IT survey based on ISO/IEC 25010 with CSUCC maintenance staff. |
- **Speaker:** Anthony Charles S. Monoy

### Slide 4: Literature Synthesis and Project Gap
- **Research Gap:** The reviewed works did not consistently combine AC intake particulate sensing, 24-hour persistence filtering, non-decreasing cumulative dust tracking, and closed-loop servicing resets within a unified platform.
- **Synthesis Matrix:**
  | Reference or Approach | What It Establishes | Relevance to AirSense |
  | :--- | :--- | :--- |
  | **Santos et al. (2021)** | IoT-connected environmental sensors support real-time AC monitoring. | Integrate cloud connectivity with dedicated AC intake particulate telemetry. |
  | **Wang & Zhang (2021) / CoolAutomation (2025)** | Particulate accumulation causes airflow restriction and higher energy consumption. | Connect airborne particulate concentration directly to preventive filter servicing decision support. |
  | **Cruz & Reyes (2020) / EcosInfo AI (2024)** | Laser light scattering provides cost-effective, real-time indoor particulate detection. | Utilize the Plantower PMS5003 laser sensor for precise multi-fraction PM acquisition. |
- **Speaker:** Anthony Charles S. Monoy

### Slide 5: System Architecture and Workflow
- **Visual:** [Figure 4.6 System Architecture Diagram](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.6_System_Architecture_Diagram.png)
- **Architecture Highlights:**
  - *Layer 1 (Sensing):* PMS5003 optical sensor counting PM1.0, PM2.5, PM10 via laser scattering at the AC intake.
  - *Layer 2 (Processing):* ESP32 microcontroller verifying 32-byte UART checksums, 12-sample moving average, 0–100% normalization.
  - *Layer 3 (Cloud):* Firebase Realtime Database synchronizing 1-min live status, 15-min history, and servicing archives.
  - *Layer 4 (Presentation):* Responsive web dashboard (HTML5/CSS3/JS/Chart.js) and SMS alert gateway.
  - *Access Control:* Frictionless open dashboard access via background Firebase Anonymous Authentication.
- **Speaker:** Michael James P. Beltran

### Slide 6: Main System Features
- **Real-Time Particulate Telemetry:** Continuous monitoring of PM1.0, PM2.5, and PM10 concentrations (µg/m³) and standardized Dust Condition % (0–100%) with 150-second connection freshness watchdog.
- **False-Alarm-Immune Alert Engine:** 24-hour continuous High persistence rule and non-decreasing Gradual Cumulative Dust Loading tracker trigger visual banners and SMS notifications.
- **Servicing Logs & Monitoring Reset:** Centralized digital servicing log archives filter washings and automatically clears active alerts while resetting the unit's dust cycle to 0.0% (Low).
- **Speaker:** Michael James P. Beltran

### Slide 7: Research Design and Development
- **Research Design:** Descriptive-Developmental (Descriptive: documenting current 1-3 month cleaning routine & pain points; Developmental: constructing IoT hardware and cloud web platform).
- **Development Methodology:** Agile Software Development (Iterative 5-phase cycle: Planning, Design, Development, Testing, Deployment & Evaluation).
- **Participating Facilities:** CSUCC Laboratory 5 (Sensor 1) and Laboratory 6 (Sensor 2) air conditioning units.
- **Phase Breakdown:**
  | Phase | Main Activities | Output |
  | :--- | :--- | :--- |
  | **Requirements Analysis** | Interview CSUCC AC maintenance personnel and define particulate monitoring needs | Hardware, software, and threshold specifications |
  | **System Design** | Plan 4-layer architecture, IPO framework, circuit schematic, DFDs, and database ERD | System design models and database schema |
  | **Development** | Construct ESP32 + PMS5003 nodes, program C++ firmware, and develop web dashboard | Working AirSense hardware and web platform |
  | **Testing and Refinement** | Perform 14-point boundary tests, HIGH exposure stress trials, and bug fixes | Empirical testing results and refined system |
- **Speaker:** Michael James P. Beltran

### Slide 8: Testing and Evaluation Protocol
- **Testing & Evaluation Framework:**
  | Component | Details | Component |
  | :--- | :--- | :--- |
  | **Technical Assessment** | Verification of sensor acquisition, UART checksum validity, and boundary classification | Technical Assessment |
  | **Respondents** | Three evaluators: CSUCC AC Maintenance Head (1) and AC Maintenance Workers (2) | Respondents |
  | **Evaluation Instrument** | CEIT-INS-IT User Acceptance Survey based on ISO/IEC 25010 Product Quality Model | Evaluation Instrument |
  | **Survey Coverage** | 15 statements covering five software quality characteristics | Survey Coverage |
  | **Rating Scale** | Five-point Likert scale, from Strongly Disagree (1) to Strongly Agree (5) | Rating Scale |
  | **Data Analysis** | Weighted means and verbal interpretations based on CEIT evaluation scale | Data Analysis |
- **Procedure:** Live system demonstration $\rightarrow$ Hands-on dashboard use $\rightarrow$ Survey completion $\rightarrow$ Statistical analysis. All 3 respondents answered 15 statements (45 valid ratings).
- **Speaker:** Regie Salabit

### Slide 9: Technical Assessment Results
- **Empirical Test Verification:**
  | Area | Target or Requirement | Reported Result |
  | :--- | :--- | :--- |
  | **Data Completeness** | Capture and store $\ge 95\%$ valid sensor readings | **Met:** 100% valid frames (669 samples, 20 historical logs, 0 checksum errors) |
  | **Boundary Classification** | Accurately categorize readings at 200 and 400 µg/m³ cutoffs | **Met:** 100% agreement across 14 controlled test points (186 = Low, 201 = Mod, 418 = High) |
  | **False-Alarm Immunity** | Prevent false cleaning alerts during brief particulate spikes | **Met:** 22-min smoke exposure (up to 1,126 µg/m³) displayed High without false 24h alert |
  | **Maintenance Alert & Reset** | Trigger cleaning alert at threshold and reset upon servicing | **Met:** Lab 5 (7.5% $\rightarrow$ 0.7%) and Lab 6 (5.2% $\rightarrow$ 0.81%) successfully triggered and reset |
  | **Dashboard Response Time** | Display updated sensor data within 3 seconds | **Met:** Measured update latency within 1 to 2 seconds over active Wi-Fi |
  | **Offline Sensor Detection** | Flag offline sensors within 150 seconds of signal loss | **Met:** Verified automatic transition to waiting/offline state |
- **Compliance:** Functional Requirements: 7 Implemented; 0 Partially Implemented (**100% Technical Compliance**).
- **Speaker:** Regie Salabit

### Slide 10: User Acceptance Evaluation Results (ISO/IEC 25010)
- **Quality Characteristics Summary:**
  | Quality Characteristic | Weighted Mean | Verbal Response | Interpretation |
  | :--- | :---: | :---: | :--- |
  | **1. Functional Suitability** | **4.78** | Strongly Agree | Highly Acceptable (Perfect 5.00 on FS3) |
  | **2. Performance Efficiency** | **4.44** | Strongly Agree | Highly Acceptable |
  | **3. Compatibility** | **4.67** | Strongly Agree | Highly Acceptable |
  | **4. Usability** | **4.67** | Strongly Agree | Highly Acceptable |
  | **5. Reliability** | **4.67** | Strongly Agree | Highly Acceptable (Perfect 5.00 on RE2) |
  | **OVERALL GRAND MEAN** | **4.65** | **Strongly Agree** | **Highly Acceptable** |
- **Speaker:** Regie Salabit

### Slide 11: Limitations and Recommendations
- **Identified Limitations vs. Recommended Improvements:**
  | Identified Limitation | Recommended Improvement |
  | :--- | :--- |
  | External intake sensor placement (cannot access blower interior due to fan blade collision hazard) | Collaborate with HVAC technicians to design a protective, manufacturer-safe return-duct probe |
  | Particulate-only monitoring (does not diagnose refrigerant leaks or compressor faults) | Integrate multi-sensor diagnostics (current transformers, temperature sensors, vibration sensors) |
  | Wi-Fi dependency for live telemetry transmission | Implement ESP32 flash memory (SPIFFS/LittleFS) or MicroSD offline buffering |
  | Hardware deployed on 2 lab units due to budget constraints | Scale deployment across all CSUCC computer laboratories, lecture halls, and offices |
  | Open dashboard access without user login or role permissions | Add Firebase Email/Password Authentication with Role-Based Access Control (RBAC) |
  | Web dashboard access only without native mobile notifications | Develop a native Android/iOS mobile application with Firebase Cloud Messaging (FCM) |
- **Speaker:** Regie Salabit

### Slide 12: Outputs and Conclusion
- **Outputs Produced:**
  - Working IoT monitoring nodes (Plantower PMS5003 + ESP32 DevKit V1)
  - Real-time web monitoring dashboard with 3D AC airflow visualization
  - Standardized Dust Condition % classification (Low, Moderate, High)
  - 24-hour persistence verification and cumulative dust loading tracker
  - Automated SMS alert notification module with per-unit cooldown
  - Centralized maintenance servicing log with automatic cycle reset
- **Conclusion:** AirSense substantially addressed the air conditioning maintenance challenges identified at CSUCC, scoring a **4.65 (Highly Acceptable)** rating from permanent maintenance personnel and confirming the operational value of condition-based maintenance.
- **Speaker:** Regie Salabit

---

## SECTION 2: BACKUP & SUPPORTING EVIDENCE SLIDES (Slides 13 to 57)
*Used dynamically during the Panel Examination & Q&A Session*

### Slides 13 & 14: Backup Supporting Evidence (Chapter Mapping)
- Maps all technical claims, testing results, and survey scores to exact chapters, tables, and figures in the bound manuscript.

### Slide 15: Detailed Project Context
- Detailed narrative of field interviews with the CSUCC HVAC Maintenance Unit, documenting current logbooks, climbing hazards, and room-to-room variation.

### Slides 16 & 17: Detailed Objectives of the Study
- Complete textual presentation of General Objective and Specific Objectives 1 through 5.

### Slides 18 & 19: Scope, Limitations & Institutional Significance
- Alignment with UN Sustainable Development Goals (SDG 3, 7, 9, 11) and the Caraga State University RDIE Agenda (2026–2030).

### Slides 20 & 21: Related Literature (RRL) & Related Systems (RRS)
- In-depth citations and academic comparisons: Santos et al. (2021), Wang & Zhang (2021), Lee et al. (2024), Patel & Kumar (2024).

### Slides 22 & 23: Synthesis and The Research Gap
- Detailed analysis of existing system weaknesses and how AirSense's 5 core innovations bridge the gap.

### Slides 24 & 25: Theoretical & Conceptual Framework
- Condition-Based Maintenance (CBM) Theory, Cyber-Physical Systems (CPS) Theory, Technology Acceptance Model (TAM), and the complete [Figure 3.1 IPO Conceptual Framework](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_3.1_IPO_Conceptual_Framework.png).

### Slides 26 & 27: Research Methodology & Agile Development Phases
- Descriptive-Developmental design narrative and the [Figure 4.1 Agile Methodology Cycle](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.1_Agile_Methodology.png).

### Slides 28 & 29: Detailed Gantt Chart Schedule
- Itemized bi-weekly task breakdown across August, September, October, and November 2026.

### Slide 30: Existing Manual AC Maintenance Practice
- Photographic and contextual breakdown of current manual inspection routines.

### Slide 31: Context Diagram (Level 0 DFD)
- High-resolution architecture visual: [Figure 4.2 Context Diagram Level 0 DFD](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.2_Context_Diagram_Level0_DFD.png).

### Slide 32: Data Flow Diagram (Level 1 DFD)
- Detailed process visual: [Figure 4.3 Data Flow Diagram Level 1 DFD](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.3_Data_Flow_Diagram_Level1.png).

### Slide 33: Entity Relationship Diagram (ERD)
- Database schema: [Figure 4.5 Entity Relationship Diagram](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.5_Entity_Relationship_Diagram.png) showing JSON node relations.

### Slide 34: UML Use Case Diagram
- Actor-boundary interactions: [Figure 4.4 UML Use Case Diagram](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.4_UML_Use_Case_Diagram.png).

### Slide 35: Circuit Diagram & Hardware Interfacing
- Electrical wiring and UART serial pinout: [Figure 3.2 Circuit Diagram](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_3.2_Circuit_Diagram.png).

### Slide 36: UI/UX & Web Dashboard Screens
- Dashboard overview visual: [Figure 4.12 Dashboard Overview](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/docs/Figures_Redesigned/Figure_4.12_Dashboard_Overview.png).

### Slides 37 to 47: Itemized Functional Requirements (FR1 to FR7)
- Detailed verification matrices of all functional requirements.

### Slides 48 to 53: Itemized Non-Functional Requirements (NFR1 to NFR6)
- Detailed verification matrices of data completeness, MRT, uptime, and usability.

### Slides 54 & 55: Evaluation Plan & Statistical Treatment
- Complete Likert scale formulas: Weighted Mean $WM = \frac{\sum (f \cdot w)}{N}$, verbal interpretation scale, and respondent criteria.

### Slide 56: Q & A Session
- **"Q & A Session — The Floor is Now Open for Discussion"**

### Slide 57: THANK YOU & Team Defense Evidence
- Features the **5 actual defense and consultation photographs** taken at Caraga State University Cabadbaran Campus, showcasing the proponents presenting before the TV screen, the lab consultation meetings, and signed adviser endorsement forms!

---

*(All 57 slides are fully embedded, styled, and verified in [AirSense_Final_Defense_Presentation.pptx](file:///c:/Capstone_Defence_Docs/Capstone_Final_Presentation/AirSense_Final_Defense_Presentation.pptx))*

