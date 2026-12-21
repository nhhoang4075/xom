// TODO(spec/05 §8): the real layout route, its query parameters and how the shared screen is chosen wait for the contract on issue #482.
export const DEMO_RECORDING_ROOM = {
  zoneName: "Phòng họp B",
  people: [
    {
      userId: "0194ef12-9a6b-7b39-ae29-31e62581c101",
      name: "Bảo",
      speaking: true,
      muted: false,
      sharing: true,
    },
    {
      userId: "0194ef12-9a6b-7b39-ae29-31e62581c102",
      name: "Hoàng",
      speaking: false,
      muted: true,
      sharing: false,
    },
    {
      userId: "0194ef12-9a6b-7b39-ae29-31e62581c103",
      name: "Linh",
      speaking: true,
      muted: false,
      sharing: false,
    },
    {
      userId: "0194ef12-9a6b-7b39-ae29-31e62581c104",
      name: "Minh Anh",
      speaking: false,
      muted: true,
      sharing: false,
    },
    {
      userId: "0194ef12-9a6b-7b39-ae29-31e62581c105",
      name: "Tuấn",
      speaking: false,
      muted: false,
      sharing: false,
    },
  ],
};

export const DEMO_SHARED_NOTES = [
  { text: "Ý tưởng", tone: "green" },
  { text: "Việc cần làm", tone: "yellow" },
  { text: "Đã xong", tone: "blue" },
  { text: "Thiết kế bản ghi", tone: "plain" },
  { text: "Trang bố cục", tone: "plain" },
  { text: "Nhãn REC", tone: "plain" },
] as const;
