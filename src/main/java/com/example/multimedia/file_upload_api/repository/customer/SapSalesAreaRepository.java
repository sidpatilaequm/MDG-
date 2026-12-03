package com.example.multimedia.file_upload_api.repository.customer;

import com.example.multimedia.file_upload_api.entity.customer.SapSalesArea;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface SapSalesAreaRepository extends JpaRepository<SapSalesArea, Long> {

    List<SapSalesArea> findBySuperAdminId(Long superAdminId);

    List<SapSalesArea> findBySuperAdminIdAndIsActiveTrueOrderBySalesOrgAscDistributionChannelAscDivisionAsc(Long superAdminId);
}
