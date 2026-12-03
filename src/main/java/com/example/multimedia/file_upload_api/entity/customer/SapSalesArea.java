package com.example.multimedia.file_upload_api.entity.customer;

import jakarta.persistence.*;
import lombok.Data;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.LocalDateTime;

/** A sales area of SAP (table TVTA): sales organization, distribution channel and division. */
@Data
@Entity
@Table(name = "sap_sales_area",
        uniqueConstraints = @UniqueConstraint(name = "uq_sap_sales_area",
                columnNames = {"super_admin_id", "sales_org", "distribution_channel", "division"}))
public class SapSalesArea {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "sap_sales_area_id")
    private Long sapSalesAreaId;

    @Column(name = "super_admin_id", nullable = false)
    private Long superAdminId;

    @Column(name = "sales_org", nullable = false, length = 4)
    private String salesOrg;

    @Column(name = "sales_org_name", length = 80)
    private String salesOrgName;

    @Column(name = "distribution_channel", nullable = false, length = 2)
    private String distributionChannel;

    @Column(name = "distribution_channel_name", length = 80)
    private String distributionChannelName;

    @Column(name = "division", nullable = false, length = 2)
    private String division;

    @Column(name = "division_name", length = 80)
    private String divisionName;

    @Column(name = "is_active")
    private Boolean isActive = true;

    @Column(name = "synced_at")
    private LocalDateTime syncedAt;

    @CreationTimestamp
    @Column(name = "created_date", updatable = false)
    private LocalDateTime createdDate;

    @UpdateTimestamp
    @Column(name = "modified_date")
    private LocalDateTime modifiedDate;
}
