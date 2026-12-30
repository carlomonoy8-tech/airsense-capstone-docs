/*
  ==============================================================================
  AIRSENSE ESP32 FIRMWARE v1.0 (12-Sample Moving Average — Production Edition)
  ==============================================================================
  Target Hardware : DOIT ESP32 DevKit V1 (NodeMCU-32S) + Plantower PMS5003
  Default Node ID : "sensor1" (Laboratory 5 - Window-Type AC Unit 1)
                    * To flash for Laboratory 6, change SENSOR_ID to "sensor2"
                      (or use Sensor2_Lab6_Reference/Sensor2_Lab6_Reference.ino)
  Averaging Window: N = 12 valid PMS5003 frames (~12 seconds per reading)
  Threshold Mode  : 80.0% Official Production Threshold + 24-Hour Persistence
  ==============================================================================
*/

#include <WiFi.h>
#include <HardwareSerial.h>
#include <Firebase_ESP_Client.h>
#include <time.h>
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

#include "addons/TokenHelper.h"
#include "addons/RTDBHelper.h"

// =====================================================
// 1. WI-FI SETTINGS
// =====================================================

const char* ssid = "Sinjirosinju";
const char* password = "12345678";

// =====================================================
// 2. FIREBASE SETTINGS
// =====================================================

#define API_KEY "AIzaSyCBHaLqf5MqXBCJPsU1BJwqM6P2mi6AU-w"
#define DATABASE_URL "https://airsense-ba372-default-rtdb.asia-southeast1.firebasedatabase.app"

// =====================================================
// 3. FIREBASE OBJECTS
// =====================================================

FirebaseData fbdo;
FirebaseAuth auth;
FirebaseConfig config;

bool firebaseSignupOK = false;

// =====================================================
// 4. PMS5003 SETTINGS
// =====================================================

// PMS5003 TX -> ESP32 GPIO16 RX
// PMS5003 RX -> ESP32 GPIO17 TX

HardwareSerial pmsSerial(2);

// =====================================================
// 5. SENSOR ID
// =====================================================

// This ESP32 is Sensor 1.
const char* SENSOR_ID = "sensor1";

// =====================================================
// 6. DUST CONDITION SETTINGS
// =====================================================

const float PM25_REFERENCE_MAX = 500.0;
const float HIGH_THRESHOLD = 80.0;

// =====================================================
// 7. SENSOR AVERAGING
// =====================================================

const int AVERAGE_SAMPLES = 12;

// =====================================================
// 8. FIREBASE TIMING
// =====================================================

const unsigned long CURRENT_DATA_INTERVAL = 60000UL;   // Every 1 minute
const unsigned long HISTORY_INTERVAL = 900000UL;       // Every 15 minutes

// =====================================================
// 9. LONG-TERM HIGH CONDITION
// =====================================================

const int REQUIRED_HIGH_HOURS = 24;                    // 24 checks (Hourly checks)
const unsigned long HIGH_CHECK_INTERVAL = 3600000UL;   // Hourly

// =====================================================
// 10. DAILY SUMMARY
// =====================================================

const unsigned long DAILY_SUMMARY_INTERVAL = 3600000UL; // Hourly

// =====================================================
// 11. MONTHLY DUST TREND (OFFICIAL PRODUCTION: 80% THRESHOLD)
// =====================================================

// Official Capstone Manuscript cleaning threshold: 80.0%
const float ADMIN_CLEANING_THRESHOLD = 80.0;

const float GRADUAL_LOAD_STEP = 0.01;

const unsigned long MONTHLY_TREND_INTERVAL = 3600000UL; // Hourly

// =====================================================
// 12. TIMING VARIABLES
// =====================================================

// Initialized so the very first valid reading pushes to Firebase immediately on boot
unsigned long lastCurrentDataSend = 0;
unsigned long lastHistorySend = 0;
unsigned long lastHighCheck = 0;
unsigned long lastDailySummarySend = 0;
unsigned long lastMonthlyTrendSend = 0;

bool initialSendDone = false;

// =====================================================
// 13. SENSOR AVERAGING VARIABLES
// =====================================================

long pm1Sum = 0;
long pm25Sum = 0;
long pm10Sum = 0;

int sampleCount = 0;

// =====================================================
// 14. CURRENT SENSOR VALUES
// =====================================================

int currentPM1 = 0;
int currentPM25 = 0;
int currentPM10 = 0;

float currentDustPercentage = 0.0;
String currentStatus = "LOW";

unsigned long currentTimestamp = 0;

// =====================================================
// 15. ALERT VARIABLES
// =====================================================

int highConditionHours = 0;

bool highDustAlert = false;
bool maintenanceAlert = false;

// =====================================================
// 16. MONTHLY TREND VARIABLES
// =====================================================

String currentMonth = "";

float monthlyDustSum = 0.0;
int monthlySamples = 0;

float monthlyAverageDust = 0.0;
unsigned long lastKnownCleanedAt = 0;

bool monthlyCleaningRecommendation = false;

// =====================================================
// 17. DAILY SUMMARY VARIABLES
// =====================================================

long dailyPM1Sum = 0;
long dailyPM25Sum = 0;
long dailyPM10Sum = 0;

float dailyDustSum = 0.0;

int dailySamples = 0;

float dailyAveragePM25 = 0.0;
float dailyAverageDust = 0.0;

String currentDate = "";

// =====================================================
// 18. GET UNIX TIMESTAMP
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

// =====================================================
// 19. GET CURRENT DATE
// =====================================================

String getCurrentDate() {
  struct tm timeinfo;

  if (!getLocalTime(&timeinfo)) {
    return "unknown";
  }

  char dateBuffer[11];

  strftime(
    dateBuffer,
    sizeof(dateBuffer),
    "%Y-%m-%d",
    &timeinfo
  );

  return String(dateBuffer);
}

// =====================================================
// 20. CALCULATE DUST PERCENTAGE
// =====================================================

float calculateDustPercentage(int pm25) {
  float percentage =
      ((float)pm25 / PM25_REFERENCE_MAX) * 100.0;

  if (percentage < 0.0) {
    percentage = 0.0;
  }

  if (percentage > 100.0) {
    percentage = 100.0;
  }

  return percentage;
}

// =====================================================
// 21. DETERMINE DUST STATUS
// =====================================================

String determineStatus(float percentage) {
  if (percentage >= 80.0) {
    return "HIGH";
  } else if (percentage >= 40.0) {
    return "MODERATE";
  } else {
    return "LOW";
  }
}

// =====================================================
// 22. READ AND VALIDATE PMS5003 FRAME
// =====================================================

bool readPMSFrame(int &pm1, int &pm25, int &pm10) {
  uint8_t frame[32];

  while (pmsSerial.available() >= 2) {

    // Find first header byte.
    if ((uint8_t)pmsSerial.peek() != 0x42) {
      pmsSerial.read();
      continue;
    }

    if (pmsSerial.available() < 2) {
      return false;
    }

    // Read first header byte.
    pmsSerial.read();

    // Validate second header byte.
    if ((uint8_t)pmsSerial.peek() != 0x4D) {
      continue;
    }

    pmsSerial.read();

    // Wait for remaining 30 bytes.
    unsigned long waitStart = millis();

    while (pmsSerial.available() < 30) {
      if (millis() - waitStart >= 100) {
        return false;
      }

      delay(1);
    }

    frame[0] = 0x42;
    frame[1] = 0x4D;

    for (int i = 2; i < 32; i++) {
      int value = pmsSerial.read();

      if (value < 0) {
        return false;
      }

      frame[i] = (uint8_t)value;
    }

    // Validate frame length.
    if (frame[2] != 0x00 || frame[3] != 0x1C) {
      Serial.println(
        "[PMS5003] Invalid frame length. Reading discarded."
      );

      continue;
    }

    // Calculate checksum.
    uint16_t calculatedChecksum = 0;

    for (int i = 0; i < 30; i++) {
      calculatedChecksum += frame[i];
    }

    uint16_t receivedChecksum =
        ((uint16_t)frame[30] << 8) | frame[31];

    if (calculatedChecksum != receivedChecksum) {
      Serial.println(
        "[PMS5003] Checksum error. Reading discarded."
      );

      continue;
    }

    // Extract particle concentration values.
    pm1 = ((uint16_t)frame[4] << 8) | frame[5];
    pm25 = ((uint16_t)frame[6] << 8) | frame[7];
    pm10 = ((uint16_t)frame[8] << 8) | frame[9];

    return true;
  }

  return false;
}

// =====================================================
// 23. UPDATE DAILY DATA
// =====================================================

void updateDailyData() {
  String newDate = getCurrentDate();

  if (newDate == "unknown") {
    return;
  }

  // Reset daily statistics when a new day begins.
  if (currentDate != "" && newDate != currentDate) {
    Serial.println("\nNew day detected.");
    Serial.println("Resetting daily statistics.");

    dailyPM1Sum = 0;
    dailyPM25Sum = 0;
    dailyPM10Sum = 0;

    dailyDustSum = 0.0;
    dailySamples = 0;

    dailyAveragePM25 = 0.0;
    dailyAverageDust = 0.0;
  }

  currentDate = newDate;

  dailyPM1Sum += currentPM1;
  dailyPM25Sum += currentPM25;
  dailyPM10Sum += currentPM10;

  dailyDustSum += currentDustPercentage;

  dailySamples++;

  if (dailySamples > 0) {
    dailyAveragePM25 =
        (float)dailyPM25Sum / dailySamples;

    dailyAverageDust =
        dailyDustSum / dailySamples;
  }
}

// =====================================================
// 24. UPDATE MONTHLY DUST TREND
// =====================================================

void updateMonthlyTrend() {
  String newMonth = getCurrentDate();

  if (newMonth == "unknown") {
    return;
  }

  if (newMonth.length() >= 7) {
    newMonth = newMonth.substring(0, 7);
  }

  // Reset monthly statistics when a new month begins.
  if (currentMonth != "" && newMonth != currentMonth) {
    Serial.println("\nNew month detected.");

    if (monthlySamples > 0) {
      monthlyAverageDust =
          monthlyDustSum / monthlySamples;
    }

    monthlyDustSum = 0.0;
    monthlySamples = 0;
    monthlyAverageDust = 0.0;

    monthlyCleaningRecommendation = false;
  }

  currentMonth = newMonth;

  monthlyDustSum += currentDustPercentage;
  monthlySamples++;

  // Gradual Cumulative Loading (0–100%): strictly non-decreasing within a service cycle!
  // Clean-air readings (0.0%) add +0.0% instead of dividing by monthlySamples and decreasing.
  if (currentDustPercentage > 0.0) {
    monthlyAverageDust += (currentDustPercentage * GRADUAL_LOAD_STEP);
    if (monthlyAverageDust > 100.0) {
      monthlyAverageDust = 100.0;
    }
  }

  float roundedMonthlyDust = roundf(monthlyAverageDust * 10.0f) / 10.0f;
  monthlyCleaningRecommendation =
      (roundedMonthlyDust >= ADMIN_CLEANING_THRESHOLD);
}

// =====================================================
// 25. SAVE MONTHLY TREND & SUMMARY
// =====================================================

void saveMonthlyTrend() {
  if (!firebaseSignupOK || !Firebase.ready()) {
    return;
  }

  if (monthlySamples <= 0 || currentMonth == "") {
    Serial.println("No monthly trend data available.");
    return;
  }

  // Payload with both property names for compatibility with dashboard bar charts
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

  // 1. Save to /monthly_trend/{sensorId}/{YYYY-MM}
  String pathTrend = "/monthly_trend/";
  pathTrend += SENSOR_ID;
  pathTrend += "/";
  pathTrend += currentMonth;
  Firebase.RTDB.setJSON(&fbdo, pathTrend, &monthlyData);

  // 2. Also save to /monthly_summary/{sensorId}/{YYYY-MM} so the web dashboard's monthly chart updates directly
  String pathSummary = "/monthly_summary/";
  pathSummary += SENSOR_ID;
  pathSummary += "/";
  pathSummary += currentMonth;

  if (Firebase.RTDB.setJSON(&fbdo, pathSummary, &monthlyData)) {
    Serial.println("\nMonthly dust trend & summary: SUCCESS");
    Serial.print("Sensor: ");
    Serial.println(SENSOR_ID);
    Serial.print("Month: ");
    Serial.println(currentMonth);
    Serial.print("Monthly average dust: ");
    Serial.print(monthlyAverageDust, 1);
    Serial.println("%");
  } else {
    Serial.print("Monthly trend: FAILED - ");
    Serial.println(fbdo.errorReason());
  }
}

// =====================================================
// 26. UPDATE LONG-TERM CONDITION
// =====================================================

void updateLongTermCondition() {
  // Immediate HIGH condition alert.
  highDustAlert =
      (currentDustPercentage >= HIGH_THRESHOLD);

  if (highDustAlert) {
    Serial.println(
      "\nHIGH DUST ALERT: 80% threshold reached."
    );
  }

  // Monthly dust trend recommendation triggers maintenance alert immediately
  if (monthlyCleaningRecommendation) {
    maintenanceAlert = true;
    Serial.println(
      "Monthly dust trend recommends maintenance."
    );
  }

  // Perform persistence check once per hour.
  if (millis() - lastHighCheck < HIGH_CHECK_INTERVAL) {
    return;
  }

  lastHighCheck = millis();

  Serial.println(
    "\n========== LONG-TERM CONDITION CHECK =========="
  );

  if (currentDustPercentage >= HIGH_THRESHOLD) {
    highConditionHours++;

    Serial.print("Persistent HIGH period: ");
    Serial.print(highConditionHours);
    Serial.print("/");
    Serial.println(REQUIRED_HIGH_HOURS);

    if (highConditionHours >= REQUIRED_HIGH_HOURS) {
      maintenanceAlert = true;

      Serial.println(
        "\nMAINTENANCE INSPECTION RECOMMENDED"
      );

      Serial.println(
        "Persistent HIGH dust condition detected."
      );
    }
  } else {
    Serial.println("Current condition is below 80%.");
    Serial.println("Persistent HIGH counter reset.");

    highConditionHours = 0;
    // Keep maintenanceAlert latched once triggered until serviced/reset via dashboard
  }

  Serial.println(
    "================================================"
  );
}

// =====================================================
// 27. SEND CURRENT SENSOR DATA
// =====================================================

void sendCurrentData() {
  if (!firebaseSignupOK || !Firebase.ready()) {
    Serial.println("Firebase is not ready.");
    return;
  }

  String basePath = "/sensors/";
  basePath += SENSOR_ID;

  // Check if the web dashboard logged a maintenance service (updated last_cleaned_at)
  // so the ESP32 resets its cumulative dust & alert state to 0% after cleaning!
  bool wasJustCleaned = false;
  if (Firebase.RTDB.getInt(&fbdo, basePath + "/last_cleaned_at")) {
    unsigned long remoteCleanedAt = (unsigned long)fbdo.intData();
    if (remoteCleanedAt > 0 && remoteCleanedAt != lastKnownCleanedAt) {
      if (lastKnownCleanedAt > 0) {
        Serial.println("\n[MAINTENANCE RESET] Servicing detected from Web Dashboard! Resetting cumulative dust to 0%.");
        monthlyDustSum = 0.0;
        monthlySamples = 0;
        monthlyAverageDust = 0.0;
        monthlyCleaningRecommendation = false;
        maintenanceAlert = false;
        highConditionHours = 0;
        wasJustCleaned = true;
      }
      lastKnownCleanedAt = remoteCleanedAt;
    }
  }

  // Keep cumulative dust synchronized across ESP32 reboots or web dashboard service resets
  if (!wasJustCleaned && Firebase.RTDB.getFloat(&fbdo, basePath + "/monthly_average_dust")) {
    float remoteCumulativeDust = fbdo.floatData();
    if (remoteCumulativeDust >= 0.0 && remoteCumulativeDust <= 100.0) {
      if (remoteCumulativeDust < monthlyAverageDust) {
        monthlyAverageDust = remoteCumulativeDust;
      } else if (remoteCumulativeDust > monthlyAverageDust) {
        monthlyAverageDust = remoteCumulativeDust;
      }
      float roundedDust = roundf(monthlyAverageDust * 10.0f) / 10.0f;
      monthlyCleaningRecommendation = (roundedDust >= ADMIN_CLEANING_THRESHOLD);
      maintenanceAlert = (monthlyCleaningRecommendation || highConditionHours >= REQUIRED_HIGH_HOURS);
    }
  }

  // If web dashboard or user acknowledged alert ("OK" clicked) while below threshold, respect remote false
  if (Firebase.RTDB.getBool(&fbdo, basePath + "/maintenance_alert")) {
    bool remoteAlert = fbdo.boolData();
    if (!remoteAlert && monthlyAverageDust < ADMIN_CLEANING_THRESHOLD && highConditionHours < REQUIRED_HIGH_HOURS) {
      maintenanceAlert = false;
      monthlyCleaningRecommendation = false;
    }
  }

  Serial.println("\nUpdating current Firebase data...");
  Serial.print("Path: ");
  Serial.println(basePath);

  bool success = true;

  #define CHECK_WRITE(operation) \
    if (!(operation)) { \
      success = false; \
      Serial.print("Firebase write failed: "); \
      Serial.println(fbdo.errorReason()); \
    }

  CHECK_WRITE(Firebase.RTDB.setInt(
      &fbdo, basePath + "/pm1_0", currentPM1));

  CHECK_WRITE(Firebase.RTDB.setInt(
      &fbdo, basePath + "/pm2_5", currentPM25));

  CHECK_WRITE(Firebase.RTDB.setInt(
      &fbdo, basePath + "/pm10", currentPM10));

  CHECK_WRITE(Firebase.RTDB.setFloat(
      &fbdo,
      basePath + "/dust_percentage",
      currentDustPercentage));

  CHECK_WRITE(Firebase.RTDB.setString(
      &fbdo, basePath + "/status", currentStatus));

  CHECK_WRITE(Firebase.RTDB.setBool(
      &fbdo, basePath + "/high_dust_alert",
      highDustAlert));

  CHECK_WRITE(Firebase.RTDB.setBool(
      &fbdo, basePath + "/maintenance_alert",
      maintenanceAlert));

  CHECK_WRITE(Firebase.RTDB.setFloat(
      &fbdo, basePath + "/monthly_average_dust",
      monthlyAverageDust));

  CHECK_WRITE(Firebase.RTDB.setFloat(
      &fbdo, basePath + "/admin_cleaning_threshold",
      ADMIN_CLEANING_THRESHOLD));

  CHECK_WRITE(Firebase.RTDB.setBool(
      &fbdo, basePath + "/monthly_cleaning_recommendation",
      monthlyCleaningRecommendation));

  CHECK_WRITE(Firebase.RTDB.setInt(
      &fbdo, basePath + "/high_condition_hours",
      highConditionHours));

  CHECK_WRITE(Firebase.RTDB.setFloat(
      &fbdo, basePath + "/daily_average_pm25",
      dailyAveragePM25));

  CHECK_WRITE(Firebase.RTDB.setFloat(
      &fbdo, basePath + "/daily_average_dust",
      dailyAverageDust));

  CHECK_WRITE(Firebase.RTDB.setString(
      &fbdo, basePath + "/current_date",
      currentDate));

  CHECK_WRITE(Firebase.RTDB.setInt(
      &fbdo, basePath + "/timestamp",
      currentTimestamp));

  #undef CHECK_WRITE

  if (success) {
    Serial.println("Current Firebase data: SUCCESS");
  } else {
    Serial.println("Current Firebase data: INCOMPLETE");
  }
}

// =====================================================
// 28. SAVE HISTORICAL DATA
// =====================================================

void saveHistory() {
  if (!firebaseSignupOK || !Firebase.ready()) {
    return;
  }

  String historyPath = "/history/";
  historyPath += SENSOR_ID;

  FirebaseJson historyData;

  historyData.set("pm1_0", currentPM1);
  historyData.set("pm2_5", currentPM25);
  historyData.set("pm10", currentPM10);

  historyData.set(
      "dust_percentage",
      currentDustPercentage);

  historyData.set("status", currentStatus);

  historyData.set("high_dust_alert", highDustAlert);
  historyData.set("maintenance_alert", maintenanceAlert);

  historyData.set(
      "high_condition_hours",
      highConditionHours);

  historyData.set(
      "monthly_average_dust",
      monthlyAverageDust);

  historyData.set(
      "monthly_cleaning_recommendation",
      monthlyCleaningRecommendation);

  historyData.set("timestamp", currentTimestamp);

  if (Firebase.RTDB.pushJSON(
        &fbdo, historyPath, &historyData)) {
    Serial.println("Historical reading: SUCCESS");
  } else {
    Serial.print("Historical reading: FAILED - ");
    Serial.println(fbdo.errorReason());
  }
}

// =====================================================
// 29. SAVE DAILY SUMMARY
// =====================================================

void saveDailySummary() {
  if (!firebaseSignupOK || !Firebase.ready()) {
    return;
  }

  if (dailySamples <= 0 || currentDate == "unknown") {
    Serial.println("No valid daily summary available.");
    return;
  }

  String path = "/daily_summary/";
  path += SENSOR_ID;
  path += "/";
  path += currentDate;

  FirebaseJson dailyData;

  dailyData.set(
      "average_pm1_0",
      (float)dailyPM1Sum / dailySamples);

  dailyData.set("average_pm2_5", dailyAveragePM25);

  dailyData.set(
      "average_pm10",
      (float)dailyPM10Sum / dailySamples);

  dailyData.set("dust_percentage", dailyAverageDust);

  dailyData.set(
      "status",
      determineStatus(dailyAverageDust));

  dailyData.set(
      "high_condition_hours",
      highConditionHours);

  dailyData.set("maintenance_alert", maintenanceAlert);

  dailyData.set("sample_count", dailySamples);
  dailyData.set("timestamp", currentTimestamp);

  if (Firebase.RTDB.setJSON(&fbdo, path, &dailyData)) {
    Serial.println("\nDaily summary: SUCCESS");

    Serial.print("Sensor: ");
    Serial.println(SENSOR_ID);

    Serial.print("Date: ");
    Serial.println(currentDate);
  } else {
    Serial.print("Daily summary: FAILED - ");
    Serial.println(fbdo.errorReason());
  }
}

// =====================================================
// 30. SETUP
// =====================================================

void setup() {
  // Disable brownout detector to prevent reset during Wi-Fi + PMS5003 fan current spike
  WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0);

  Serial.begin(115200);
  delay(1500); // Allow PMS5003 fan inrush current to stabilize before turning on Wi-Fi radio

  // Start PMS5003 UART.
  pmsSerial.begin(9600, SERIAL_8N1, 16, 17);

  Serial.println("\n============================================");
  Serial.println("          AIRSENSE ESP32 SYSTEM");
  Serial.println("============================================\n");

  Serial.print("Sensor ID: ");
  Serial.println(SENSOR_ID);

  // Connect to Wi-Fi.
  Serial.println("\nConnecting to Wi-Fi...");

  WiFi.mode(WIFI_STA);
  WiFi.begin(ssid, password);
  WiFi.setTxPower(WIFI_POWER_11dBm); // Reduce RF current spike on USB power

  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }

  Serial.println("\nWi-Fi connected!");

  Serial.print("IP Address: ");
  Serial.println(WiFi.localIP());

  Serial.print("Wi-Fi RSSI: ");
  Serial.print(WiFi.RSSI());
  Serial.println(" dBm");

  // Synchronize time using UTC+8.
  configTime(
      8 * 3600,
      0,
      "pool.ntp.org",
      "time.google.com",
      "time.nist.gov"
  );

  Serial.println("\nSynchronizing time...");

  struct tm timeinfo;

  if (getLocalTime(&timeinfo, 10000)) {
    currentDate = getCurrentDate();
    currentTimestamp = getTimestamp();

    Serial.print("Current Date: ");
    Serial.println(currentDate);

    Serial.print("Unix Timestamp: ");
    Serial.println(currentTimestamp);
  } else {
    currentDate = "unknown";
    currentTimestamp = 0;

    Serial.println(
      "WARNING: Time synchronization failed."
    );
  }

  // Configure Firebase.
  Serial.println("\nConfiguring Firebase...");

  config.api_key = API_KEY;
  config.database_url = DATABASE_URL;
  config.token_status_callback = tokenStatusCallback;

  Firebase.reconnectNetwork(true);
  fbdo.setBSSLBufferSize(4096, 1024);

  // Anonymous Firebase authentication.
  Serial.println("\nSigning in anonymously...");

  if (Firebase.signUp(&config, &auth, "", "")) {
    Serial.println(
      "Firebase anonymous sign-in successful!"
    );

    firebaseSignupOK = true;
  } else {
    Serial.println(
      "Firebase anonymous sign-in FAILED."
    );

    Serial.print("Error: ");
    Serial.println(
      config.signer.signupError.message.c_str()
    );

    firebaseSignupOK = false;
  }

  // Initialize Firebase.
  Firebase.begin(&config, &auth);
  Firebase.reconnectWiFi(true);

  if (firebaseSignupOK) {
    Serial.println("\nFirebase initialized.");
  } else {
    Serial.println("\nFirebase authentication failed.");
  }

  Serial.println("\nPMS5003 is ready...\n");

  Serial.println("============================================");
  Serial.println("             SYSTEM READY");
  Serial.println("============================================\n");

  Serial.println("Monitoring configuration:");
  Serial.println("- Sensor ID: sensor1");
  Serial.println("- UART: GPIO16 RX / GPIO17 TX");
  Serial.println("- PMS5003 checksum validation: enabled");
  Serial.println("- PMS5003 averaging: 12 valid readings");
  Serial.println("- Current data: every 1 minute");
  Serial.println("- Historical data: every 15 minutes");
  Serial.println("- HIGH condition: 80%");
  Serial.println("- Immediate HIGH alert: enabled");
  Serial.println("- Persistent HIGH checks: hourly");
  Serial.println("- Maintenance threshold: 24 checks");

  Serial.print("- Admin cleaning threshold: ");
  Serial.print(ADMIN_CLEANING_THRESHOLD, 1);
  Serial.println("%");

  Serial.println("- Monthly dust trend: enabled");
  Serial.println("- Daily summary: enabled");

  Serial.println("\nFirebase paths for this device:");
  Serial.println("/sensors/sensor1");
  Serial.println("/history/sensor1");
  Serial.println("/daily_summary/sensor1");
  Serial.println("/monthly_summary/sensor1");
  Serial.println("/monthly_trend/sensor1");
}

// =====================================================
// 31. MAIN LOOP
// =====================================================

void loop() {

  // Check Wi-Fi connection.
  if (WiFi.status() != WL_CONNECTED) {
    Serial.println("\nWi-Fi disconnected!");
    Serial.println("Reconnecting...");

    WiFi.disconnect();
    WiFi.begin(ssid, password);
    WiFi.setTxPower(WIFI_POWER_11dBm);

    delay(5000);
    return;
  }

  // Read valid PMS5003 frame.
  int pm1;
  int pm25;
  int pm10;

  if (readPMSFrame(pm1, pm25, pm10)) {

    // Add valid measurements to the average.
    pm1Sum += pm1;
    pm25Sum += pm25;
    pm10Sum += pm10;

    sampleCount++;

    // Wait for 12 valid readings (~12 seconds).
    if (sampleCount < AVERAGE_SAMPLES) {
      delay(1);
      return;
    }

    // Calculate averages.
    currentPM1 = pm1Sum / AVERAGE_SAMPLES;
    currentPM25 = pm25Sum / AVERAGE_SAMPLES;
    currentPM10 = pm10Sum / AVERAGE_SAMPLES;

    // Reset averaging variables.
    sampleCount = 0;

    pm1Sum = 0;
    pm25Sum = 0;
    pm10Sum = 0;

    // Calculate dust indicator and status.
    currentDustPercentage =
        calculateDustPercentage(currentPM25);

    currentStatus =
        determineStatus(currentDustPercentage);

    currentTimestamp = getTimestamp();

    // Update daily and monthly statistics.
    updateDailyData();
    updateMonthlyTrend();

    // Evaluate alerts.
    updateLongTermCondition();

    // Display sensor reading.
    Serial.println("\n--------------------------------------------");
    Serial.println("          AIRSENSE SENSOR READING");
    Serial.println("--------------------------------------------");

    Serial.print("Sensor: ");
    Serial.println(SENSOR_ID);

    Serial.print("PM1.0: ");
    Serial.print(currentPM1);
    Serial.println(" ug/m3");

    Serial.print("PM2.5: ");
    Serial.print(currentPM25);
    Serial.println(" ug/m3");

    Serial.print("PM10: ");
    Serial.print(currentPM10);
    Serial.println(" ug/m3");

    Serial.print("\nDust Condition Indicator: ");
    Serial.print(currentDustPercentage, 1);
    Serial.println("%");

    Serial.print("Current Status: ");
    Serial.println(currentStatus);

    Serial.print("\nDaily Average PM2.5: ");
    Serial.print(dailyAveragePM25, 1);
    Serial.println(" ug/m3");

    Serial.print("Daily Average Dust: ");
    Serial.print(dailyAverageDust, 1);
    Serial.println("%");

    Serial.print("\nPersistent HIGH Hours: ");
    Serial.print(highConditionHours);
    Serial.print("/");
    Serial.println(REQUIRED_HIGH_HOURS);

    Serial.print("Immediate HIGH Alert: ");
    Serial.println(highDustAlert ? "YES" : "NO");

    Serial.print("Monthly Average Dust: ");
    Serial.print(monthlyAverageDust, 1);
    Serial.println("%");

    Serial.print("Admin Cleaning Threshold: ");
    Serial.print(ADMIN_CLEANING_THRESHOLD, 1);
    Serial.println("%");

    Serial.print("Monthly Cleaning Recommendation: ");
    Serial.println(
        monthlyCleaningRecommendation ? "YES" : "NO"
    );

    Serial.print("Maintenance Recommendation: ");

    if (maintenanceAlert) {
      Serial.println("YES");
      Serial.println(
        "MAINTENANCE INSPECTION RECOMMENDED"
      );
    } else {
      Serial.println("NO");
    }

    Serial.print("\nDate: ");
    Serial.println(currentDate);

    Serial.print("Timestamp: ");
    Serial.println(currentTimestamp);

    Serial.print("Wi-Fi RSSI: ");
    Serial.print(WiFi.RSSI());
    Serial.println(" dBm");

    // Firebase updates.
    if (firebaseSignupOK && Firebase.ready()) {

      // Current sensor readings: every 1 minute.
      if (!initialSendDone || millis() - lastCurrentDataSend >= CURRENT_DATA_INTERVAL) {
        lastCurrentDataSend = millis();
        initialSendDone = true;
        sendCurrentData();
      }

      // Historical data recording: every 15 minutes.
      if (millis() - lastHistorySend >= HISTORY_INTERVAL) {
        lastHistorySend = millis();

        Serial.println(
          "\nSaving historical reading..."
        );

        saveHistory();
      }

      // Daily summary updates: hourly.
      if (millis() - lastDailySummarySend >= DAILY_SUMMARY_INTERVAL) {
        lastDailySummarySend = millis();

        Serial.println(
          "\nUpdating daily summary..."
        );

        saveDailySummary();
      }

      // Monthly summary and trend updates: hourly.
      if (millis() - lastMonthlyTrendSend >= MONTHLY_TREND_INTERVAL) {
        lastMonthlyTrendSend = millis();

        Serial.println(
          "\nUpdating monthly dust trend & summary..."
        );

        saveMonthlyTrend();
      }

    } else {
      Serial.println(
        "\nFirebase is not ready yet."
      );
    }

    Serial.println(
      "\n--------------------------------------------\n"
    );
  }

  delay(10);
}
