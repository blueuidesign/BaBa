-- 0180 đổi tỷ lệ đậu đỏ, óc chó, hạnh nhân. Các kiểm thử cũ viết với tỷ lệ 1 (ở production tỷ lệ được đặt bằng tay 14/12,
-- không qua migration), nên database kiểm thử đưa về 1; t_84 tự đặt tỷ lệ khi cần.
update ingredients set cook_ratio = 1 where code in ('dau_do', 'oc_cho', 'hanh_nhan') and cooked_of is null and soaked_of is null and frozen_of is null;
