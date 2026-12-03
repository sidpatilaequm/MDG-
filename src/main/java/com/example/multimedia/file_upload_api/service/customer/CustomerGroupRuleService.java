package com.example.multimedia.file_upload_api.service.customer;

import com.example.multimedia.file_upload_api.entity.CompanyDetails;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The portal's logic for customer groups 1 to 5 (KVGR1 to KVGR5) of a sales area.
 *
 * NOT DECIDED YET: the rules for the five groups have not been given, so this proposes nothing
 * and the five fields are filled by hand. When the rules are known they go into propose() and
 * nothing else changes: saving a sales area already asks this class for every group the user left
 * blank, and the screen's "Propose customer groups" button calls it too.
 */
@Service
public class CustomerGroupRuleService {

    /** True once propose() holds real rules. The screen uses it to say whether proposals exist. */
    public boolean hasRules() {
        return false;
    }

    /**
     * @param company   the customer
     * @param general   general data of the customer, by SAP field name (COUNTRY, REGION, KUKLA, BRSCH, ...)
     * @param salesArea the sales area being saved, by SAP field name (VKORG, VTWEG, SPART, BZIRK, KDGRP, VKBUR, VKGRP, ...)
     * @return values to propose, keyed KVGR1 to KVGR5; a group that no rule decides is left out
     */
    public Map<String, String> propose(CompanyDetails company, Map<String, String> general, Map<String, String> salesArea) {
        return new LinkedHashMap<>();
    }
}
