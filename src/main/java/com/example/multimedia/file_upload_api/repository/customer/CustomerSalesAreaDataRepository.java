package com.example.multimedia.file_upload_api.repository.customer;

import com.example.multimedia.file_upload_api.entity.customer.CustomerSalesAreaData;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CustomerSalesAreaDataRepository extends JpaRepository<CustomerSalesAreaData, Long> {

    List<CustomerSalesAreaData> findByProfile_CustomerBpProfileIdOrderBySalesOrgAscDistributionChannelAscDivisionAsc(Long profileId);

    Optional<CustomerSalesAreaData> findByProfile_CustomerBpProfileIdAndSalesOrgAndDistributionChannelAndDivision(
            Long profileId, String salesOrg, String distributionChannel, String division);

    long countByProfile_CustomerBpProfileId(Long profileId);
}
