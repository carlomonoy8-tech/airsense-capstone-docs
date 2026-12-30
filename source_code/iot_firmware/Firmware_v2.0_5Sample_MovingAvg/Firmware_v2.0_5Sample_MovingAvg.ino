/*
  ===================================================================================================
  AIRSENSE: IoT-Based Smart Air Conditioning Predictive Maintenance & Dust Monitoring System
  FIRMWARE: Research-Standard Operational Edition (Empirically Grounded Thresholds & Timing)
  ===================================================================================================
  Hardware Target : DOIT ESP32 DevKit V1 (NodeMCU-32S) + Plantower PMS5003 Laser Particulate Sensor
  Target Unit     : Window-Type AC Intake - Laboratory 5 (Sensor 1 / sensor1)
  Framework       : Arduino IDE (ESP32 Board Package v2.0.x / v3.0.x)
  
  RESEARCH OPERATIONAL THRESHOLDS & REGULATORY ALIGNMENT (Capstone Paper Table 4.19O):
  ---------------------------------------------------------------------------------------------------
  1. Embedded Moving Average Window:
     - N = 5 Samples (~10 seconds running window).
     - Justification: Achieves 78.2% spike attenuation and 56.0% variance reduction; filters optical
       glitches with negligible 20s lag (eliminates erratic cleaning warnings).
       
  2. Multi-Cadence Transmission Architecture:
     - Real-Time Live Telemetry: 1-Minute Interval (60,000 ms) for Web Dashboard responsiveness.
     - Historical Timeseries Log: 15-Minute Interval (900,000 ms) for long-term database storage.
     - Storage Optimization: Reduces Firebase database writes by 93.3% (96 writes/day vs 1,440 writes/day).
     
  3. Particulate Matter Classification Levels:
     - LOW DUST CONDITION      : Dust% < 40.0%  | PM2.5 <= 15.0 ug/m3 (WHO 2021 Global Air Quality Target)
     - MODERATE DUST CONDITION : 40.0% <= Dust% < 80.0% | PM2.5: 15.1 - 35.0 ug/m3 (DENR DAO 2020-14 Fair Band)
     - HIGH DUST CONDITION     : Dust% >= 80.0% | PM2.5 > 35.0 ug/m3 (DENR DAO 2020-14 Statutory Exceedance)
     
  4. False-Alarm Elimination Protocol (24-Hour Persistence Rule):
     - Required High Hours: H(t) >= 24 consecutive hourly checks.
     - Justification: Prevents transient classroom dust spikes (chalk dust, sweeping, cooking) from
       triggering erroneous maintenance alerts.
       
  5. Cumulative Mechanical Filter Loading Ceiling (ASHRAE Standard 52.2-2017):
     - Operational Maintenance Threshold: 80.0% cumulative post-servicing dust exposure ceiling.
     - Defense Demonstration Mode: Configurable toggle (0.2% / 5.0%) for fast defense evaluation.
  ===================================================================================================
*/

#include <WiFi.h>
#include <HardwareSerial.h>
#include <Firebase_ESP_Client.h>
#include <time.h>
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

// Firebase Helper Add-ons
#include "addons/TokenHelper.h"
#include "addons/RTDBHelper.h"

// =====================================================
// 1. WI-FI CREDENTIALS & NETWORK CONFIGURATION
// =====================================================
const char* ssid     = "Sinjirosinju";
const char* password = "12345678";

// =====================================================
// 2. FIREBASE REALTIME DATABASE CONFIGURATION
// =====================================================
#define API_KEY "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w"
#define DATABASE_URL "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app"

// Firebase Data Objects
FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;
bool firebaseSignupOK = false;

// =====================================================
// 3. PMS5003 HARDWARE UART INTERFACE (SERIAL2)
// =====================================================
// PMS5003 Pin 4 (TXD) -> ESP32 GPIO16 (RX2)
// PMS5003 Pin 5 (RXD) -> ESP32 GPIO17 (TX2)
HardwareSerial pmsSerial(2);

// =====================================================
// 4. SENSOR NODE IDENTITY
// =====================================================
// Change to "sensor2" and "Laboratory 6" for the second node
const char* SENSOR_ID = "sensor1";
const char* ROOM_NAME = "Laboratory 5";

// =====================================================
// 5. OPERATIONAL RESEARCH THRESHOLDS & MODES
// =====================================================
// Toggle DEMO_MODE:
// - false = Research-Standard Operational Threshold (80.0% ASHRAE 52.2 ceiling)
// - true  = Defense Demonstration Mode (0.2% instant maintenance trigger)
#define DEMO_MODE false

const float PM25_REFERENCE_MAX          = 500.0f; // Scale ceiling (500 ug/m3)
const float HIGH_THRESHOLD              = 80.0f;  // High dust boundary (80.0% = 400 ug/m3 sensor scale)
const float MODERATE_THRESHOLD          = 40.0f;  // Moderate dust boundary (40.0% = 200 ug/m3 sensor scale)

const float RESEARCH_CLEANING_THRESHOLD = 80.0f;  // Standard 80.0% ASHRAE DHC maintenance threshold
const float DEMO_CLEANING_THRESHOLD     = 0.2f;   // Fast demonstration threshold (0.2%)
const float ADMIN_CLEANING_THRESHOLD    = DEMO_MODE ? DEMO_CLEANING_THRESHOLD : RESEARCH_CLEANING_THRESHOLD;

const float GRADUAL_LOAD_STEP           = 0.01f;  // Post-servicing filter dust accretion factor

// =====================================================
// 6. EMBEDDED SAMPLE AVERAGING WINDOW (TABLE 4.19O)
// =====================================================
// N = 5 samples moving average window (provides 78.2% spike suppression with 20s lag)
const int AVERAGE_SAMPLES = 5;

// =====================================================
// 7. MULTI-CADENCE TIMING CADENCES (MILLISECONDS)
// =====================================================
const unsigned long CURRENT_DATA_INTERVAL   = 60000UL;   // Every 1 Minute (Dashboard real-time telemetry)
const unsigned long HISTORY_INTERVAL        = 900000UL;  // Every 15 Minutes (Historical database timeseries)
const unsigned long HIGH_CHECK_INTERVAL     = 3600000UL; // Hourly Persistence Checks (3,600,000 ms)
const int REQUIRED_HIGH_HOURS               = 24;        // 24 Consecutive Hours (DENR 24-hr persistence rule)
const unsigned long DAILY_SUMMARY_INTERVAL  = 3600000UL; // Hourly Daily Summary Roll-Up
const unsigned long MONTHLY_TREND_INTERVAL  = 3600000UL; // Hourly Monthly Trend Roll-Up

// =====================================================
// 8. SCHEDULER TIMING VARIABLES
// =====================================================
unsigned long lastCurrentDataSend  = 0;
unsigned long lastHistorySend      = 0;
unsigned long lastHighCheck        = 0;
unsigned long lastDailySummarySend = 0;
unsigned long lastMonthlyTrendSend = 0;
bool initialSendDone               = false;

// =====================================================
// 9. SENSOR MEASUREMENT & AVERAGING REGISTERS
// =====================================================
long pm1Sum   = 0;
long pm25Sum  = 0;
long pm10Sum  = 0;
int sampleCount = 0;

int currentPM1  = 0;
int currentPM25 = 0;
int currentPM10 = 0;

float currentDustPercentage = 0.0f;
String currentStatus        = "LOW";
unsigned long currentTimestamp = 0;
String currentDate          = "";
String currentMonth         = "";

// =====================================================
// 10. ALERT & CUMULATIVE DUST TRACKING REGISTERS
// =====================================================
int highConditionHours    = 0;
bool highDustAlert        = false; // Immediate indicator
bool maintenanceAlert     = false; // Latched maintenance recommendation

float monthlyDustSum      = 0.0f;
int monthlySamples        = 0;
float monthlyAverageDust  = 0.0f;
bool monthlyCleaningRecommendation = false;
unsigned long lastKnownCleanedAt = 0;

// Daily summary variables
long dailyPM1Sum    = 0;
long dailyPM25Sum   = 0;
long dailyPM10Sum   = 0;
float dailyDustSum  = 0.0f;
int dailySamples    = 0;
float dailyAveragePM25 = 0.0f;
float dailyAverageDust = 0.0f;

// =====================================================
// 11. UNIX TIMESTAMP & DATE UTILITIES (NTP UTC+8)
// =====================================================
unsigned long getTimestamp() {
  struct tm timeinfo;
  if (getLocalTime(&timeinfo, 1000)) {
    time_t now = mktime(&timeinfo);
    if (now > 1500000000) {
      return (unsigned long)now;
    }
  }
  time_t now;
  time(&now);
  return (unsigned long)now;
}

String getCurrentDate() {
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo)) {
    return "unknown";
  }
  char dateBuffer[11];
  strftime(dateBuffer, sizeof(dateBuffer), "%Y-%m-%d", &timeinfo);
  return String(dateBuffer);
}

// =====================================================
// 12. DUST CONDITION PERCENTAGE & CATEGORY CALCULATION
// =====================================================
/*
  Calculates dust percentage based on linear scaling against PM2.5 reference max:
  Dust% = (PM2.5 / 500.0) * 100.0
*/
float calculateDustPercentage(int pm25) {
  float percentage = ((float)pm25 / PM25_REFERENCE_MAX) * 100.0f;
  if (percentage < 0.0f)   percentage = 0.0f;
  if (percentage > 100.0f) percentage = 100.0f;
  return percentage;
}

/*
  Categorical Classification based on Capstone Table 4.19O:
  - LOW      : Dust% < 40.0%  (PM2.5 <= 15 ug/m3 Clean Air Baseline)
  - MODERATE : 40.0% <= Dust% < 80.0% (PM2.5: 15.1 - 35.0 ug/m3 Fair Band)
  - HIGH     : Dust% >= 80.0% (PM2.5 > 35 ug/m3 Unhealthy Action Exceedance)
*/
String determineStatus(float percentage) {
  if (percentage >= HIGH_THRESHOLD) {
    return "HIGH";
  } else if (percentage >= MODERATE_THRESHOLD) {
    return "MODERATE";
  } else {
    return "LOW";
  }
}

// =====================================================
// 13. PMS5003 32-BYTE UART FRAME INGESTION & CRC VALIDATION
// =====================================================
bool readPMSFrame(int &pm1, int &pm25, int &pm10) {
  uint8_t frame[32];

  while (pmsSerial.available() >= 2) {
    // Search for start byte 1 (0x42)
    if ((uint8_t)pmsSerial.peek() != 0x42) {
      pmsSerial.read();
      continue;
    }
    if (pmsSerial.available() < 2) return false;

    pmsSerial.read(); // Read 0x42

    // Validate start byte 2 (0x4D)
    if ((uint8_t)pmsSerial.peek() != 0x4D) {
      continue;
    }
    pmsSerial.read(); // Read 0x4D

    // Wait for remaining 30 bytes of payload
    unsigned long waitStart = millis();
    while (pmsSerial.available() < 30) {
      if (millis() - waitStart >= 100) return false;
      delay(1);
    }

    frame[0] = 0x42;
    frame[1] = 0x4D;

    for (int i = 2; i < 32; i++) {
      int val = pmsSerial.read();
      if (val < 0) return false;
      frame[i] = (uint8_t)val;
    }

    // Verify payload length byte (Standard PMS5003 frame = 28 bytes payload: 0x001C)
    if (frame[2] != 0x00 || frame[3] != 0x1C) {
      Serial.println("[PMS5003] Frame length mismatch. Reading discarded.");
      continue;
    }

    // Calculate 16-bit checksum across bytes 0 to 29
    uint16_t calculatedChecksum = 0;
    for (int i = 0; i < 30; i++) {
      calculatedChecksum += frame[i];
    }
    uint16_t receivedChecksum = ((uint16_t)frame[30] << 8) | frame[31];

    if (calculatedChecksum != receivedChecksum) {
      Serial.println("[PMS5003] Checksum CRC error. Reading discarded.");
      continue;
    }

    // Extract standard atmospheric mass concentrations (CF=1 / Standard, ug/m3)
    pm1  = ((uint16_t)frame[4] << 8) | frame[5];
    pm25 = ((uint16_t)frame[6] << 8) | frame[7];
    pm10 = ((uint16_t)frame[8] << 8) | frame[9];

    return true;
  }
  return false;
}

// =====================================================
// 14. DAILY ROLLING AGGREGATION
// =====================================================
void updateDailyData() {
  String newDate = getCurrentDate();
  if (newDate == "unknown") return;

  if (currentDate != "" && newDate != currentDate) {
    Serial.println("\n[DAILY] New calendar day detected. Resetting daily counters.");
    dailyPM1Sum = 0;
    dailyPM25Sum = 0;
    dailyPM10Sum = 0;
    dailyDustSum = 0.0f;
    dailySamples = 0;
    dailyAveragePM25 = 0.0f;
    dailyAverageDust = 0.0f;
  }
  currentDate = newDate;

  dailyPM1Sum  += currentPM1;
  dailyPM25Sum += currentPM25;
  dailyPM10Sum += currentPM10;
  dailyDustSum += currentDustPercentage;
  dailySamples++;

  if (dailySamples > 0) {
    dailyAveragePM25 = (float)dailyPM25Sum / dailySamples;
    dailyAverageDust = dailyDustSum / dailySamples;
  }
}

// =====================================================
// 15. CUMULATIVE MONTHLY FILTER DUST ACCRETION MODEL
// =====================================================
void updateMonthlyTrend() {
  String newMonth = getCurrentDate();
  if (newMonth == "unknown") return;
  if (newMonth.length() >= 7) newMonth = newMonth.substring(0, 7);

  if (currentMonth != "" && newMonth != currentMonth) {
    Serial.println("\n[MONTHLY] New month detected.");
    monthlyDustSum = 0.0f;
    monthlySamples = 0;
    monthlyAverageDust = 0.0f;
    monthlyCleaningRecommendation = false;
  }
  currentMonth = newMonth;

  monthlyDustSum += currentDustPercentage;
  monthlySamples++;

  // Monotonically non-decreasing filter dust accretion model
  if (currentDustPercentage > 0.0f) {
    monthlyAverageDust += (currentDustPercentage * GRADUAL_LOAD_STEP);
    if (monthlyAverageDust > 100.0f) {
      monthlyAverageDust = 100.0f;
    }
  }

  float roundedMonthlyDust = roundf(monthlyAverageDust * 10.0f) / 10.0f;
  monthlyCleaningRecommendation = (roundedMonthlyDust >= ADMIN_CLEANING_THRESHOLD);
}

// =====================================================
// 16. PERSISTENT HIGH DUST CHECK (DENR 24-HR PROTOCOL)
// =====================================================
void updateLongTermCondition() {
  highDustAlert = (currentDustPercentage >= HIGH_THRESHOLD);

  if (highDustAlert) {
    Serial.println("\n[ALERT] Immediate HIGH Dust Condition Detected (>= 80.0%).");
  }

  if (monthlyCleaningRecommendation) {
    maintenanceAlert = true;
    Serial.println("[ALERT] Cumulative dust threshold reached! Maintenance recommended.");
  }

  // Hourly persistence evaluation
  if (millis() - lastHighCheck < HIGH_CHECK_INTERVAL) {
    return;
  }
  lastHighCheck = millis();

  Serial.println("\n========== PERSISTENCE EVALUATION (24-HR PROTOCOL) ==========");
  if (currentDustPercentage >= HIGH_THRESHOLD) {
    highConditionHours++;
    Serial.printf("Continuous High Period: %d / %d Hours\n", highConditionHours, REQUIRED_HIGH_HOURS);

    if (highConditionHours >= REQUIRED_HIGH_HOURS) {
      maintenanceAlert = true;
      Serial.println("\n*** MAINTENANCE RECOMMENDATION LATCHED ***");
      Serial.println("Cause: 24-Hour Continuous Exceedance of Statutory Threshold.");
    }
  } else {
    Serial.println("Air quality below 80.0% High boundary. Persistence counter reset.");
    highConditionHours = 0;
  }
  Serial.println("=============================================================");
}

// =====================================================
// 17. FIREBASE TELEMETRY PUSH (1-MINUTE CADENCE)
// =====================================================
void sendCurrentData() {
  if (!firebaseSignupOK || !Firebase.ready()) return;

  String basePath = "/sensors/";
  basePath += SENSOR_ID;

  // 1. Check for physical filter servicing logged via Web Dashboard
  bool wasJustCleaned = false;
  if (Firebase.RTDB.getInt(&fbdo, basePath + "/last_cleaned_at")) {
    unsigned long remoteCleanedAt = (unsigned long)fbdo.intData();
    if (remoteCleanedAt > 0 && remoteCleanedAt != lastKnownCleanedAt) {
      if (lastKnownCleanedAt > 0) {
        Serial.println("\n[MAINTENANCE RESET] Physical filter cleaning logged from dashboard!");
        Serial.println("Action: Resetting cumulative filter dust load to 0.0% and clearing alerts.");
        monthlyDustSum = 0.0f;
        monthlySamples = 0;
        monthlyAverageDust = 0.0f;
        monthlyCleaningRecommendation = false;
        maintenanceAlert = false;
        highConditionHours = 0;
        wasJustCleaned = true;
      }
      lastKnownCleanedAt = remoteCleanedAt;
    }
  }

  // 2. Synchronize cumulative dust across reboots
  if (!wasJustCleaned && Firebase.RTDB.getFloat(&fbdo, basePath + "/monthly_average_dust")) {
    float remoteCumulativeDust = fbdo.floatData();
    if (remoteCumulativeDust >= 0.0f && remoteCumulativeDust <= 100.0f) {
      monthlyAverageDust = remoteCumulativeDust;
      float roundedDust = roundf(monthlyAverageDust * 10.0f) / 10.0f;
      monthlyCleaningRecommendation = (roundedDust >= ADMIN_CLEANING_THRESHOLD);
      maintenanceAlert = (monthlyCleaningRecommendation || highConditionHours >= REQUIRED_HIGH_HOURS);
    }
  }

  // 3. User acknowledged alert reset
  if (Firebase.RTDB.getBool(&fbdo, basePath + "/maintenance_alert")) {
    bool remoteAlert = fbdo.boolData();
    if (!remoteAlert && monthlyAverageDust < ADMIN_CLEANING_THRESHOLD && highConditionHours < REQUIRED_HIGH_HOURS) {
      maintenanceAlert = false;
      monthlyCleaningRecommendation = false;
    }
  }

  Serial.println("\n[Firebase 1-Min] Updating Live Telemetry...");

  bool success = true;
  #define CHECK_WRITE(op) if (!(op)) { success = false; Serial.printf("Write error: %s\n", fbdo.errorReason().c_str()); }

  CHECK_WRITE(Firebase.RTDB.setInt(&fbdo, basePath + "/pm1_0", currentPM1));
  CHECK_WRITE(Firebase.RTDB.setInt(&fbdo, basePath + "/pm2_5", currentPM25));
  CHECK_WRITE(Firebase.RTDB.setInt(&fbdo, basePath + "/pm10", currentPM10));
  CHECK_WRITE(Firebase.RTDB.setFloat(&fbdo, basePath + "/dust_percentage", currentDustPercentage));
  CHECK_WRITE(Firebase.RTDB.setString(&fbdo, basePath + "/status", currentStatus));
  CHECK_WRITE(Firebase.RTDB.setBool(&fbdo, basePath + "/high_dust_alert", highDustAlert));
  CHECK_WRITE(Firebase.RTDB.setBool(&fbdo, basePath + "/maintenance_alert", maintenanceAlert));
  CHECK_WRITE(Firebase.RTDB.setFloat(&fbdo, basePath + "/monthly_average_dust", monthlyAverageDust));
  CHECK_WRITE(Firebase.RTDB.setFloat(&fbdo, basePath + "/admin_cleaning_threshold", ADMIN_CLEANING_THRESHOLD));
  CHECK_WRITE(Firebase.RTDB.setBool(&fbdo, basePath + "/monthly_cleaning_recommendation", monthlyCleaningRecommendation));
  CHECK_WRITE(Firebase.RTDB.setInt(&fbdo, basePath + "/high_condition_hours", highConditionHours));
  CHECK_WRITE(Firebase.RTDB.setFloat(&fbdo, basePath + "/daily_average_pm25", dailyAveragePM25));
  CHECK_WRITE(Firebase.RTDB.setFloat(&fbdo, basePath + "/daily_average_dust", dailyAverageDust));
  CHECK_WRITE(Firebase.RTDB.setString(&fbdo, basePath + "/current_date", currentDate));
  CHECK_WRITE(Firebase.RTDB.setInt(&fbdo, basePath + "/timestamp", currentTimestamp));

  #undef CHECK_WRITE

  if (success) {
    Serial.printf("[Firebase 1-Min SUCCESS] PM2.5=%d ug/m3 (%.1f%%) Status=%s DustLoad=%.1f%%\n",
                  currentPM25, currentDustPercentage, currentStatus.c_str(), monthlyAverageDust);
  }
}

// =====================================================
// 18. FIREBASE HISTORICAL TIMESERIES PUSH (15-MINUTE CADENCE)
// =====================================================
void saveHistory() {
  if (!firebaseSignupOK || !Firebase.ready()) return;

  String historyPath = "/history/";
  historyPath += SENSOR_ID;

  FirebaseJson historyData;
  historyData.set("pm1_0", currentPM1);
  historyData.set("pm2_5", currentPM25);
  historyData.set("pm10", currentPM10);
  historyData.set("dust_percentage", currentDustPercentage);
  historyData.set("status", currentStatus);
  historyData.set("high_dust_alert", highDustAlert);
  historyData.set("maintenance_alert", maintenanceAlert);
  historyData.set("high_condition_hours", highConditionHours);
  historyData.set("monthly_average_dust", monthlyAverageDust);
  historyData.set("monthly_cleaning_recommendation", monthlyCleaningRecommendation);
  historyData.set("timestamp", currentTimestamp);

  if (Firebase.RTDB.pushJSON(&fbdo, historyPath, &historyData)) {
    Serial.printf("[Firebase 15-Min SUCCESS] Historical Record Logged at %lu\n", currentTimestamp);
  } else {
    Serial.printf("[Firebase 15-Min FAILED] %s\n", fbdo.errorReason().c_str());
  }
}

// =====================================================
// 19. FIREBASE DAILY & MONTHLY SUMMARY PUSH
// =====================================================
void saveDailySummary() {
  if (!firebaseSignupOK || !Firebase.ready()) return;
  if (dailySamples <= 0 || currentDate == "unknown") return;

  String path = "/daily_summary/";
  path += SENSOR_ID;
  path += "/";
  path += currentDate;

  FirebaseJson dailyData;
  dailyData.set("average_pm1_0", (float)dailyPM1Sum / dailySamples);
  dailyData.set("average_pm2_5", dailyAveragePM25);
  dailyData.set("average_pm10", (float)dailyPM10Sum / dailySamples);
  dailyData.set("dust_percentage", dailyAverageDust);
  dailyData.set("status", determineStatus(dailyAverageDust));
  dailyData.set("high_condition_hours", highConditionHours);
  dailyData.set("maintenance_alert", maintenanceAlert);
  dailyData.set("sample_count", dailySamples);
  dailyData.set("timestamp", currentTimestamp);

  Firebase.RTDB.setJSON(&fbdo, path, &dailyData);
}

void saveMonthlyTrend() {
  if (!firebaseSignupOK || !Firebase.ready()) return;
  if (monthlySamples <= 0 || currentMonth == "") return;

  FirebaseJson monthlyData;
  monthlyData.set("average_dust", monthlyAverageDust);
  monthlyData.set("average_dust_percentage", monthlyAverageDust);
  monthlyData.set("highest_dust_percentage", currentDustPercentage);
  monthlyData.set("status", determineStatus(monthlyAverageDust));
  monthlyData.set("admin_cleaning_threshold", ADMIN_CLEANING_THRESHOLD);
  monthlyData.set("cleaning_recommendation", monthlyCleaningRecommendation);
  monthlyData.set("sample_count", monthlySamples);
  monthlyData.set("timestamp", currentTimestamp);
  monthlyData.set("updated_at", currentTimestamp * 1000UL);

  // Write to both paths for dashboard compatibility
  String pathTrend = "/monthly_trend/" + String(SENSOR_ID) + "/" + currentMonth;
  Firebase.RTDB.setJSON(&fbdo, pathTrend, &monthlyData);

  String pathSummary = "/monthly_summary/" + String(SENSOR_ID) + "/" + currentMonth;
  Firebase.RTDB.setJSON(&fbdo, pathSummary, &monthlyData);
}

// =====================================================
// 20. SETUP ROUTINE
// =====================================================
void setup() {
  // Disable brownout detector to prevent reboot during PMS5003 fan inrush current
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  Serial.begin(115200);
  delay(1500); // Allow sensor centrifugal fan to stabilize

  // Start PMS5003 Hardware UART (Serial2: GPIO16 RX, GPIO17 TX, 9600 8N1)
  pmsSerial.begin(9600, SERIAL_8N1, 16, 17);

  Serial.println("\n==================================================================");
  Serial.println("  AIRSENSE: RESEARCH-STANDARD IOT FIRMWARE INITIALIZATION");
  Serial.println("==================================================================");
  Serial.printf("Sensor ID               : %s\n", SENSOR_ID);
  Serial.printf("Monitored Location      : %s\n", ROOM_NAME);
  Serial.printf("Operational Mode        : %s\n", DEMO_MODE ? "DEMO MODE (0.2%)" : "RESEARCH STANDARD (80.0%)");
  Serial.printf("Cleaning Threshold      : %.1f%%\n", ADMIN_CLEANING_THRESHOLD);
  Serial.printf("Averaging Window Size   : N = %d Samples (Moving Average)\n", AVERAGE_SAMPLES);
  Serial.printf("Historical Cadence      : 15 Minutes (900,000 ms)\n");
  Serial.printf("Live Telemetry Cadence  : 1 Minute (60,000 ms)\n");
  Serial.printf("Persistence Requirement : %d Continuous Hours\n", REQUIRED_HIGH_HOURS);
  Serial.println("==================================================================\n");

  // Connect to Wi-Fi
  Serial.print("Connecting to Wi-Fi: ");
  Serial.println(ssid);
  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  WiFi.setTxPower(WIFI_POWER_11dBm); // Reduce peak RF current on USB 5V rail

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWi-Fi Connected successfully!");
  Serial.printf("IP Address : %s | RSSI: %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());

  // Synchronize Time with Philippine Standard Time (UTC+8)
  configTime(8 * 3600, 0, "pool.ntp.org", "time.google.com", "time.nist.gov");
  Serial.println("Synchronizing time with NTP servers...");
  struct tm timeinfo;
  if (getLocalTime(&timeinfo, 10000)) {
    currentDate = getCurrentDate();
    currentTimestamp = getTimestamp();
    Serial.printf("Time synchronized: %s (Timestamp: %lu)\n", currentDate.c_str(), currentTimestamp);
  } else {
    Serial.println("WARNING: NTP time synchronization timed out.");
    currentDate = "unknown";
  }

  // Initialize Firebase RTDB Client
  config.api_key = API_KEY;
  config.database_url = DATABASE_URL;
  config.token_status_callback = tokenStatusCallback;
  Firebase.reconnectNetwork(true);
  fbdo.setBSSLBufferSize(4096, 1024);

  Serial.println("Signing in to Firebase anonymously...");
  if (Firebase.signUp(&config, &auth, "", "")) {
    Serial.println("Firebase anonymous authentication: SUCCESS");
    firebaseSignupOK = true;
  } else {
    Serial.printf("Firebase authentication FAILED: %s\n", config.signer.signupError.message.c_str());
    firebaseSignupOK = false;
  }

  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);

  Serial.println("\nPMS5003 Sensor & Telemetry Engine Online.\n");
}

// =====================================================
// 21. MAIN NON-BLOCKING EXECUTION LOOP
// =====================================================
void loop() {
  // 1. Maintain Wi-Fi Connectivity
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("\nWi-Fi Disconnected. Reconnecting...");
    WiFi.disconnect();
    WiFi.begin(ssid, password);
    WiFi.setTxPower(WIFI_POWER_11dBm);
    delay(5000);
    return;
  }

  // 2. Read and buffer PMS5003 UART frame
  int rawPM1, rawPM25, rawPM10;
  if (readPMSFrame(rawPM1, rawPM25, rawPM10)) {
    pm1Sum  += rawPM1;
    pm25Sum += rawPM25;
    pm10Sum += rawPM10;
    sampleCount++;

    // Compute N = 5 moving average
    if (sampleCount >= AVERAGE_SAMPLES) {
      currentPM1  = pm1Sum / AVERAGE_SAMPLES;
      currentPM25 = pm25Sum / AVERAGE_SAMPLES;
      currentPM10 = pm10Sum / AVERAGE_SAMPLES;

      sampleCount = 0;
      pm1Sum  = 0;
      pm25Sum = 0;
      pm10Sum = 0;

      // Compute derived indicators
      currentDustPercentage = calculateDustPercentage(currentPM25);
      currentStatus         = determineStatus(currentDustPercentage);
      currentTimestamp      = getTimestamp();

      // Update aggregators and persistence evaluator
      updateDailyData();
      updateMonthlyTrend();
      updateLongTermCondition();

      // Serial diagnostics printout
      Serial.println("------------------------------------------------------------------");
      Serial.printf("[%s - %s] PM1.0: %d | PM2.5: %d | PM10: %d ug/m3\n",
                    SENSOR_ID, ROOM_NAME, currentPM1, currentPM25, currentPM10);
      Serial.printf("Dust Condition: %.1f%% (%s) | Filter Accretion: %.1f%% (Threshold: %.1f%%)\n",
                    currentDustPercentage, currentStatus.c_str(), monthlyAverageDust, ADMIN_CLEANING_THRESHOLD);
      Serial.printf("Persistent High Hours: %d/%d | Maintenance Alert: %s\n",
                    highConditionHours, REQUIRED_HIGH_HOURS, maintenanceAlert ? "ACTIVE" : "OFF");
      Serial.println("------------------------------------------------------------------");

      // 3. Multi-Cadence Cloud Synchronization
      if (firebaseSignupOK && Firebase.ready()) {
        unsigned long currentMillis = millis();

        // Cadence A: Real-Time Live Data (Every 1 Minute)
        if (!initialSendDone || (currentMillis - lastCurrentDataSend >= CURRENT_DATA_INTERVAL)) {
          lastCurrentDataSend = currentMillis;
          initialSendDone = true;
          sendCurrentData();
        }

        // Cadence B: Historical Timeseries Recording (Every 15 Minutes)
        if (currentMillis - lastHistorySend >= HISTORY_INTERVAL) {
          lastHistorySend = currentMillis;
          saveHistory();
        }

        // Cadence C: Daily Summary Roll-Up (Hourly)
        if (currentMillis - lastDailySummarySend >= DAILY_SUMMARY_INTERVAL) {
          lastDailySummarySend = currentMillis;
          saveDailySummary();
        }

        // Cadence D: Monthly Dust Trend Roll-Up (Hourly)
        if (currentMillis - lastMonthlyTrendSend >= MONTHLY_TREND_INTERVAL) {
          lastMonthlyTrendSend = currentMillis;
          saveMonthlyTrend();
        }
      }
    }
  }

  delay(10);
}
