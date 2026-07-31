"use strict";

const PRIVACY_NOTICE_VERSION = "2026-07-31";
const TERMS_VERSION = "2026-07-31";
const MINIMUM_USER_AGE = 18;

const CV_PROCESSING_CONFIRMATION_TYPE = "cv_processing_confirmation";
const CV_PROCESSING_CONFIRMATION_TEXT = "I ask RoleSift to process the CV/profile text I provide for this extraction. If AI extraction is available, RoleSift will send that text to OpenAI API from its server to extract factual job-fit fields. RoleSift will not save the original text or file.";

const PROFILE_STORAGE_CONFIRMATION_TYPE = "profile_storage_confirmation";
const PROFILE_STORAGE_CONFIRMATION_TEXT = "I choose to save my reviewed structured CV facts and job-search preferences to my RoleSift account for future scans. RoleSift will not save the original CV text or file. I can delete the structured profile in Settings.";

module.exports = {
  PRIVACY_NOTICE_VERSION,
  TERMS_VERSION,
  MINIMUM_USER_AGE,
  CV_PROCESSING_CONFIRMATION_TYPE,
  CV_PROCESSING_CONFIRMATION_TEXT,
  PROFILE_STORAGE_CONFIRMATION_TYPE,
  PROFILE_STORAGE_CONFIRMATION_TEXT
};
