package com.example.multimedia.file_upload_api.entity.customer;

import jakarta.persistence.*;
import lombok.Data;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

/**
 * Sales area data of a customer (SAP table KNVV), one row per sales area.
 *
 * The additional data of the sales area has its own columns so it can be searched and reported on:
 * sales district, customer group, sales office, sales group and customer groups 1 to 5. Every
 * other KNVV field that was filled is in dataJson.
 */
@Data
@Entity
@Table(name = "customer_sales_area_data",
        uniqueConstraints = @UniqueConstraint(name = "uq_customer_sales_area",
                columnNames = {"customer_bp_profile_id", "sales_org", "distribution_channel", "division"}))
public class CustomerSalesAreaData {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "customer_sales_area_data_id")
    private Long customerSalesAreaDataId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "customer_bp_profile_id", nullable = false)
    private CustomerBpProfile profile;

    @Column(name = "sales_org", nullable = false, length = 4)
    private String salesOrg;                  // VKORG

    @Column(name = "distribution_channel", nullable = false, length = 2)
    private String distributionChannel;       // VTWEG

    @Column(name = "division", nullable = false, length = 2)
    private String division;                  // SPART

    @Column(name = "sales_district", length = 6)
    private String salesDistrict;             // BZIRK

    @Column(name = "customer_group", length = 2)
    private String customerGroup;             // KDGRP

    @Column(name = "sales_office", length = 4)
    private String salesOffice;               // VKBUR

    @Column(name = "sales_group", length = 3)
    private String salesGroup;                // VKGRP

    @Column(name = "customer_group_1", length = 3)
    private String customerGroup1;            // KVGR1

    @Column(name = "customer_group_2", length = 3)
    private String customerGroup2;            // KVGR2

    @Column(name = "customer_group_3", length = 3)
    private String customerGroup3;            // KVGR3

    @Column(name = "customer_group_4", length = 3)
    private String customerGroup4;            // KVGR4

    @Column(name = "customer_group_5", length = 3)
    private String customerGroup5;            // KVGR5

    /** KVGR fields whose value came from the portal's rules and not from the user, comma separated. */
    @Column(name = "groups_from_rules", length = 40)
    private String groupsFromRules;

    @Column(name = "data_json", columnDefinition = "LONGTEXT")
    private String dataJson;

    @CreationTimestamp
    @Column(name = "created_date", updatable = false)
    private LocalDateTime createdDate;

    @UpdateTimestamp
    @Column(name = "modified_date")
    private LocalDateTime modifiedDate;
}
