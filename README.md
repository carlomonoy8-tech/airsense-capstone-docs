# AirSense: Capstone Documentation, Turnover Package & Source Archive

> **Confidential / Private Repository** — Contains filled university IP/legal forms (`ip_forms/`) and active Firebase/TextBee/Wi-Fi configuration parameters inside `source_code/`. Keep this repository **private** or redact credentials and remove `ip_forms/` before ever making it public.

**Official Title:** *AirSense: An IoT-Based Condition Monitoring and Maintenance Alert System for Air-Conditioning Unit*  
**Institution:** Caraga State University Cabadbaran Campus (CSUCC) — College of Engineering and Information Technology (CEIT), BSIT  
**Proponents:** Michael James P. Beltran, Anthony Charles S. Monoy, Regie Salabit  
**Adviser:** Mario B. Caday  
**Deployed Units:** Computer Laboratory 5 (`sensor1`) & Computer Laboratory 6 (`sensor2`) — Window-Type AC Units  
**Live Cloud Dashboard:** https://airsense-ba372.web.app

---

## Repository Structure

| Folder | Contents |
|---|---|
| [`papers/`](papers/) | Final Capstone Manuscript (PDF & DOCX, including latest Dec 17 formatted DOCX), IEEE Conference Paper (PDF & DOCX), IT114 HCI Project Paper, Scientific Threshold Analysis, and IoT Firmware Research Standard Documentation |
| [`papers/forms_and_surveys/`](papers/forms_and_surveys/) | Official CEIT appendices, CEIT-UR-E4, CEIT-UR-F2 Turnover Certificate, Faculty Consultation Record Sheet, Panel Revisions Checking Guide, ISO/IEC 25010 Survey Instrument & evaluation datasets |
| [`presentations/`](presentations/) | Final Defense Presentation (`.pptx`), SINAG 2026 Colloquium Presentation (`.pptx` & `.pdf`), and IT114 HCI Presentation (`.pptx`) |
| [`scripts/`](scripts/) | Final Oral Defense Script, Panel Q&A guides, Slide Deck Guide, and SINAG 2026 Pitching Study Material (DOCX & printable PDFs) |
| [`turnover/`](turnover/) | System Turn-Over Package manuals: Staff Quick Start & Checklist, User's Manual & Hardware Wiring Guide, Circuit Schematic, Hardware Inventory Checklist, Printable Node Labels, Firebase Cloud Handover Guide, TextBee SMS Gateway Setup Guide, Credential Transfer Sheet, and Print Instructions |
| [`figures/`](figures/) | All 44 high-resolution redesigned figures, architecture diagrams, DFDs, schematics, empirical plots, and web UI screenshots |
| [`ip_forms/`](ip_forms/) | Filled CSUCC IP & legal documentation: NDA, IP Disclosure Form (`F-IPD-001`), Deeds of Assignment (Copyright & Patent/UM), Certification of Substantial Use of University Resources, and Proponent Client Profiles |
| [`source_code/web_app/`](source_code/web_app/) | AirSense Web Dashboard v2.0 (HTML/CSS/JS, Firebase Hosting config, local launcher, and PHP SMS fallback API) |
| [`source_code/iot_firmware/`](source_code/iot_firmware/) | ESP32 + Plantower PMS5003 Arduino firmware (`v2.0` 5-sample moving average recommended, `v1.0` 12-sample moving average + Sensor 2 reference) and flashing/Wi-Fi guide |

---

## Key Document Highlights

### Core Manuscripts & Papers (`papers/`)
- `AirSense_Final_Capstone_Manuscript.pdf` — Official final capstone manuscript PDF (turnover archive)
- `AirSense_Final_Capstone_Manuscript.docx` — Official final capstone manuscript Word file
- `AirSense_Final_Capstone_Manuscript_Formatted_Dec17.docx` — Latest formatted revision (Dec 17, 2026)
- `AirSense_IEEE_Conference_Paper.pdf` & `.docx` — IEEE-format conference paper
- `AirSense_IT114_Project_Paper.docx` — IT114 HCI project paper
- `Research_Paper_AirSense_Scientific_Threshold_Analysis.docx` & `.md` — Empirical threshold & regulatory alignment analysis
- `IoT_Code_Research_Standard_Documentation.docx` — Research-standard firmware specification

### Presentations & Scripts (`presentations/` & `scripts/`)
- `presentations/AirSense_Final_Defense_Presentation.pptx`
- `presentations/AirSense_SINAG2026_Presentation.pptx` & `.pdf`
- `presentations/AirSense_IT114_HCI_Presentation.pptx`
- `scripts/AirSense_Final_Defense_Script.md`
- `scripts/AirSense_SINAG2026_Pitching_Study_Material.pdf` & `_Printable.pdf`

### System Turnover Guides (`turnover/`)
- `00_STAFF_QUICK_START_AND_TURNOVER_CHECKLIST.pdf` / `.docx`
- `AirSense_Users_Manual_and_Hardware_Wiring_Guide.pdf` / `.docx`
- `AirSense_Firebase_Configuration_and_Cloud_Handover_Guide.pdf` / `.docx`
- `AirSense_SMS_Gateway_Setup_Instructions.pdf` / `.docx`
- `AirSense_Hardware_Inventory_and_Inspection_Checklist.pdf` / `.docx`
- `Node_Physical_Labels_Printable_A4.pdf`
- `AirSense_Credential_and_Admin_Transfer_Sheet.pdf` / `.docx`
- `00_PRINT_INSTRUCTIONS.txt`
